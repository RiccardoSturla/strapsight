"""Reading an upload without writing it to disk."""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from typing import BinaryIO

from fastapi import HTTPException, Request
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

MAX_UPLOAD_BYTES = 50 * 1024 * 1024
"""One year of data takes a few megabytes."""


@dataclass(frozen=True)
class Upload:
    """The parts of an analysis request."""

    file: BinaryIO
    settings: str
    password: str | None = field(repr=False)


class _InMemoryParser(MultiPartParser):
    """The standard parser moves files over 1 MB to disk. Zero means never."""

    spool_max_size = 0


class _TooLarge(MultiPartException):
    """The parser closes its files when it meets an error of this family."""


@asynccontextmanager
async def read_upload(request: Request) -> AsyncGenerator[Upload]:
    """Give the `file`, `settings` and optional `password` of a form, then release the memory."""
    if not request.headers.get("content-type", "").startswith("multipart/form-data"):
        raise HTTPException(415, "Send the file as multipart/form-data.")
    try:
        parser = _InMemoryParser(request.headers, _limited(request), max_files=1, max_fields=2)
        form = await parser.parse()
    except _TooLarge:
        limit = MAX_UPLOAD_BYTES // 2**20
        raise HTTPException(413, f"The file is larger than {limit} MB.") from None
    except MultiPartException, KeyError:  # a missing boundary is a KeyError
        raise HTTPException(400, "The form could not be read.") from None

    try:
        file, settings, password = form.get("file"), form.get("settings"), form.get("password")
        if not isinstance(file, UploadFile):
            raise HTTPException(400, "The form has no file.")
        if isinstance(settings, UploadFile) or isinstance(password, UploadFile):
            raise HTTPException(400, "The form could not be read.")
        yield Upload(file=file.file, settings=settings or "{}", password=password or None)
    finally:
        await form.close()


async def _limited(request: Request) -> AsyncGenerator[bytes]:
    """Pass the body on and stop as soon as it is too large."""
    received = 0
    async for chunk in request.stream():
        received += len(chunk)
        if received > MAX_UPLOAD_BYTES:
            raise _TooLarge("too large")
        yield chunk
