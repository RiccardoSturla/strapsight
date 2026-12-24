"""Find and read the CSV files of a Zepp export, without interpreting them."""

import re
from collections.abc import Iterator
from contextlib import contextmanager
from io import BytesIO
from pathlib import Path
from typing import IO, BinaryIO
from zipfile import ZIP_DEFLATED, BadZipFile, ZipFile

import pandas as pd
import pyzipper

# Columns needed from each file. Files that are not listed, USER included, are never opened.
TABLES: dict[str, dict[str, str]] = {
    "SLEEP": {
        "date": "str",
        "deepSleepTime": "int64",
        "shallowSleepTime": "int64",
        "wakeTime": "int64",
        "REMTime": "int64",
        "start": "str",
        "stop": "str",
    },
    "SLEEP_MINUTE": {"date": "str", "time": "str", "stage": "category"},
    "HEARTRATE_AUTO": {"date": "str", "time": "str", "heartRate": "int64"},
    "ACTIVITY_MINUTE": {"date": "str", "time": "str", "steps": "int64"},
    "SPORT": {"type": "int64", "startTime": "str", "sportTime(s)": "int64"},
}

OPTIONAL_TABLES = {"HEARTRATE_AUTO", "ACTIVITY_MINUTE", "SPORT"}
"""Tables that may be missing: some results still make sense without them."""

MAX_TABLE_BYTES = 200 * 1024 * 1024
"""One year takes about 10 MB per table. A small ZIP can hide a huge file, so size is limited."""


class ExportError(Exception):
    """The export cannot be read. The message is safe to show: it holds no user data."""


def read_export(source: Path | BinaryIO, password: str | None = None) -> dict[str, pd.DataFrame]:
    """Read the tables used by the analysis from a ZIP file or an extracted folder.

    Args:
        source: Path to a ZIP file or folder, or an open binary ZIP file.
        password: Password of the ZIP file, if it has one.

    Returns:
        One table per name in `TABLES`, with dates and times still as text. An optional table
        that is not in the export is empty.

    Raises:
        ExportError: If the export is incomplete, unreadable or in another format.
    """
    if isinstance(source, Path) and source.is_dir():
        return _read_folder(source)
    return _read_zip(source, password)


def write_tables(tables: dict[str, pd.DataFrame]) -> bytes:
    """Return a ZIP file without password that holds these tables and nothing else.

    `read_export` gives the same tables back. The other files and columns of the export are gone,
    and with them the profile.
    """
    archive = BytesIO()
    with ZipFile(archive, "w", ZIP_DEFLATED) as target:
        for table, frame in tables.items():
            target.writestr(f"{table}/{table}_0.csv", frame.to_csv(index=False))
    return archive.getvalue()


def _read_folder(folder: Path) -> dict[str, pd.DataFrame]:
    names = [path.relative_to(folder).as_posix() for path in folder.rglob("*.csv")]
    tables = {}
    for table in TABLES:
        name = _find(table, names)
        if name is None:
            tables[table] = _empty_table(table)
            continue
        with (folder / name).open("rb") as file:
            tables[table] = _read_table(table, file)
    return tables


def _read_zip(source: Path | BinaryIO, password: str | None) -> dict[str, pd.DataFrame]:
    with _readable_zip_errors(), pyzipper.AESZipFile(source) as archive:
        if password:
            archive.setpassword(password.encode())
        names = archive.namelist()
        tables = {}
        for table in TABLES:
            name = _find(table, names)
            if name is None:
                tables[table] = _empty_table(table)
                continue
            if archive.getinfo(name).file_size > MAX_TABLE_BYTES:
                raise ExportError(f"The {table} file is too large.")
            with archive.open(name) as file:
                tables[table] = _read_table(table, file)
        return tables


@contextmanager
def _readable_zip_errors() -> Iterator[None]:
    """Replace ZIP library errors, which can contain file names, with safe messages."""
    try:
        yield
    except BadZipFile, pyzipper.BadZipFile:  # two unrelated classes
        raise ExportError("The file is not a valid ZIP, or the password is wrong.") from None
    except RuntimeError:
        # Raised by the ZIP library for a missing or wrong password.
        raise ExportError("The ZIP is protected: the password is missing or wrong.") from None


def _find(table: str, names: list[str]) -> str | None:
    """Return the only file of a table, or None if an optional table is missing.

    File names end with a timestamp that always changes.
    """
    pattern = re.compile(rf"(^|/){table}/{table}_\d+\.csv$")
    matches = [name for name in names if pattern.search(name)]
    if not matches and table in OPTIONAL_TABLES:
        return None
    if len(matches) != 1:
        raise ExportError(f"Expected one {table} file in the export, found {len(matches)}.")
    return matches[0]


def _empty_table(table: str) -> pd.DataFrame:
    return pd.DataFrame(columns=list(TABLES[table])).astype(TABLES[table])


def _read_table(table: str, file: IO[bytes]) -> pd.DataFrame:
    columns = TABLES[table]
    try:
        # The files start with a byte order mark, and SLEEP escapes quotes with a backslash.
        return pd.read_csv(
            file,
            encoding="utf-8-sig",
            escapechar="\\",
            usecols=list(columns),
            dtype=columns,
        )
    except ValueError:
        raise ExportError(f"The {table} file does not have the expected format.") from None
