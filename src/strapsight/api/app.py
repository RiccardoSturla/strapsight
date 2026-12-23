"""The web application, in demo or private mode."""

import logging
from collections.abc import Awaitable, Callable
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from traceback import extract_tb
from typing import Any, Literal
from zoneinfo import ZoneInfo

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.staticfiles import StaticFiles

from strapsight.api.models import (
    AnalysisOut,
    Config,
    NotCalculableOut,
    PreferencesIn,
    Problem,
    ReportOut,
    SettingsIn,
    to_json,
)
from strapsight.api.upload import MAX_UPLOAD_BYTES, Upload, read_upload
from strapsight.ingest.export import ExportError, read_export
from strapsight.report import Preferences, Report, analyse, make_report
from strapsight.result import NotCalculable
from strapsight.synthetic import DEMO_PERSON, make_export
from strapsight.timeline import Timeline, build_timeline

Mode = Literal["demo", "private"]

WEB_FOLDER = Path(__file__).parents[3] / "web" / "dist"
"""The built interface. Without it only the API is served."""

LOCAL_HOSTS = ["127.0.0.1", "localhost"]
SECURITY_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'self'; object-src 'none'; base-uri 'none'; "
        "form-action 'self'; frame-ancestors 'none'"
    ),
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
}
UPLOAD_FORM = {
    "requestBody": {
        "required": True,
        "content": {
            "multipart/form-data": {
                "schema": {
                    "type": "object",
                    "required": ["file", "settings"],
                    "properties": {
                        "file": {"type": "string", "format": "binary"},
                        "settings": {"type": "string", "description": "SettingsIn as JSON"},
                        "password": {"type": "string"},
                    },
                }
            }
        },
    }
}
PROBLEMS: dict[int | str, dict[str, Any]] = {
    code: {"model": Problem} for code in (400, 413, 415, 422)
}

logger = logging.getLogger("strapsight")


def create_app(mode: Mode) -> FastAPI:
    """Build the application. Only private mode has a way to upload a file."""
    # The interactive documentation is off: it would load scripts from another server
    app = FastAPI(title="Strapsight", docs_url=None, redoc_url=None)
    app.middleware("http")(_protect)
    if mode == "private":
        # A page on another site cannot reach the app through a host name of its own
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=LOCAL_HOSTS)
    app.add_exception_handler(RequestValidationError, _explain_invalid_request)
    app.add_exception_handler(ExportError, _explain_unreadable_export)

    @app.get("/api/config")
    def config() -> Config:
        return Config(mode=mode, max_upload_bytes=MAX_UPLOAD_BYTES)

    @app.post("/api/demo", response_model=AnalysisOut, responses={422: {"model": Problem}})
    def demo(preferences: PreferencesIn) -> ReportOut | NotCalculableOut:
        return to_json(_demo_report(preferences.to_preferences()))

    if mode == "private":

        @app.post(
            "/api/analyses",
            response_model=AnalysisOut,
            responses=PROBLEMS,
            openapi_extra=UPLOAD_FORM,
        )
        async def analyses(request: Request) -> ReportOut | NotCalculableOut:
            async with read_upload(request) as upload:
                return await run_in_threadpool(_analyse_upload, upload)

    if WEB_FOLDER.is_dir():
        app.mount("/", StaticFiles(directory=WEB_FOLDER, html=True))
    return app


def _analyse_upload(upload: Upload) -> ReportOut | NotCalculableOut:
    try:
        settings = SettingsIn.model_validate_json(upload.settings)
    except ValidationError as error:
        raise RequestValidationError(error.errors()) from None
    tables = read_export(upload.file, upload.password)
    return to_json(analyse(tables, settings.zone(), settings.to_preferences()))


@lru_cache(maxsize=1)
def _demo_timeline() -> Timeline:
    archive = BytesIO()
    make_export(DEMO_PERSON).write_zip(archive)
    timeline = build_timeline(read_export(archive), ZoneInfo(DEMO_PERSON.home_zone))
    assert isinstance(timeline, Timeline)
    return timeline


def prepare_demo() -> None:
    """Compute the default demo in advance, so that the first visitor does not wait for it."""
    _demo_report(PreferencesIn().to_preferences())


@lru_cache(maxsize=32)
def _demo_report(preferences: Preferences) -> Report | NotCalculable:
    return make_report(_demo_timeline(), preferences)


async def _protect(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    """Add security headers, and keep the text of unexpected errors out of logs and answers.

    That text can quote the data that caused the error, so only its type and place are logged.
    """
    try:
        response = await call_next(request)
    except Exception as error:
        place = extract_tb(error.__traceback__)[-1]
        name = type(error).__name__
        logger.error("Unexpected %s at %s:%s", name, Path(place.filename).name, place.lineno)
        response = JSONResponse({"detail": "The analysis failed unexpectedly."}, status_code=500)
    response.headers.update(SECURITY_HEADERS)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


async def _explain_invalid_request(request: Request, error: Exception) -> JSONResponse:
    """Say which field is wrong. The standard answer would repeat the value that was sent."""
    assert isinstance(error, RequestValidationError)
    problems = [
        f"{'.'.join(str(part) for part in problem['loc'] if part != 'body')}: {problem['msg']}"
        for problem in error.errors()
    ]
    return JSONResponse({"detail": "; ".join(problems)}, status_code=422)


async def _explain_unreadable_export(request: Request, error: Exception) -> JSONResponse:
    return JSONResponse({"detail": str(error)}, status_code=422)
