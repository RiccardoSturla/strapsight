from io import BytesIO
from pathlib import Path

import pytest
import pyzipper

from strapsight.ingest.export import TABLES, ExportError, read_export
from strapsight.synthetic import SyntheticExport

BOM = "\ufeff"
PASSWORD = "correct horse"
USER_ID = "0000000000"

# One line per file, in the layout Zepp writes. All values are invented.
FILES = {
    "SLEEP": (
        "date,deepSleepTime,shallowSleepTime,wakeTime,start,stop,REMTime,naps\n"
        "2025-01-10,80,240,5,2025-01-09 22:00:00+0000,2025-01-10 05:00:00+0000,95,"
        '"[{\\"start\\":\\"2020-01-01 00:00:10+0000\\",'
        '\\"end\\":\\"2020-01-01 00:00:20+0000\\"}]"\n'
        "2025-01-11,0,0,0,2025-01-11 00:00:00+0000,2025-01-11 00:00:00+0000,0,\n"
    ),
    "SLEEP_MINUTE": "date,time,stage,hr,respiratory_rate\n2025-01-11,23:59,LIGHT,,\n",
    "HEARTRATE_AUTO": "date,time,heartRate\n2025-01-10,00:00,60\n2025-01-10,24:10,61\n",
    "ACTIVITY_MINUTE": "date,time,steps\n2025-01-10,09:00,40\n",
    "SPORT": "type,startTime,sportTime(s),distance(m)\n1,2025-01-10 17:00:00+0000,1800,-1.0\n",
    "USER": f"userId\n{USER_ID}\n",
}


def path_of(table: str) -> str:
    return f"{table}/{table}_1700000000000.csv"


def make_folder(root: Path, files: dict[str, str]) -> Path:
    for table, text in files.items():
        path = root / path_of(table)
        path.parent.mkdir()
        path.write_text(BOM + text, encoding="utf-8", newline="")
    return root


def make_zip(files: dict[str, str], password: str | None = None) -> BytesIO:
    buffer = BytesIO()
    encryption = pyzipper.WZ_AES if password else None
    with pyzipper.AESZipFile(buffer, "w", pyzipper.ZIP_DEFLATED, encryption=encryption) as archive:
        if password:
            archive.setpassword(password.encode())
        for table, text in files.items():
            archive.writestr(path_of(table), BOM + text)
    buffer.seek(0)
    return buffer


def test_folder_plain_zip_and_protected_zip_give_the_same_tables(tmp_path: Path) -> None:
    from_folder = read_export(make_folder(tmp_path, FILES))
    from_zip = read_export(make_zip(FILES))
    from_protected_zip = read_export(make_zip(FILES, PASSWORD), PASSWORD)

    assert set(from_folder) == set(TABLES)
    for table, frame in from_folder.items():
        assert frame.equals(from_zip[table])
        assert frame.equals(from_protected_zip[table])


def test_byte_order_mark_and_escaped_quotes_do_not_break_columns() -> None:
    sleep = read_export(make_zip(FILES))["SLEEP"]

    assert sleep["date"].tolist() == ["2025-01-10", "2025-01-11"]
    assert sleep["REMTime"].tolist() == [95, 0]


def test_unusual_times_are_kept_as_written() -> None:
    heart_rate = read_export(make_zip(FILES))["HEARTRATE_AUTO"]

    assert heart_rate["time"].tolist() == ["00:00", "24:10"]


def test_user_file_is_never_opened() -> None:
    archive = make_zip(FILES)
    opened: list[str] = []
    original = pyzipper.AESZipFile.open

    def spy(self: object, name: str, *args: object, **kwargs: object) -> object:
        opened.append(name)
        return original(self, name, *args, **kwargs)

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(pyzipper.AESZipFile, "open", spy)
        read_export(archive)

    assert sorted(opened) == sorted(path_of(table) for table in TABLES)


@pytest.mark.parametrize("password", [None, "", "wrong"])
def test_missing_or_wrong_password_is_explained(password: str | None) -> None:
    with pytest.raises(ExportError, match="password is missing or wrong"):
        read_export(make_zip(FILES, PASSWORD), password)


def test_file_that_is_not_a_zip_is_explained() -> None:
    with pytest.raises(ExportError, match="not a valid ZIP"):
        read_export(BytesIO(b"not a zip"))


def test_missing_sleep_file_is_named() -> None:
    files = {table: text for table, text in FILES.items() if table != "SLEEP"}

    with pytest.raises(ExportError, match="Expected one SLEEP file in the export, found 0"):
        read_export(make_zip(files))


def test_missing_optional_files_are_read_as_empty(tmp_path: Path) -> None:
    files = {table: FILES[table] for table in ("SLEEP", "SLEEP_MINUTE")}

    for tables in (read_export(make_zip(files)), read_export(make_folder(tmp_path, files))):
        assert len(tables["SLEEP"]) == 2
        for table in ("HEARTRATE_AUTO", "ACTIVITY_MINUTE", "SPORT"):
            assert tables[table].empty
            assert list(tables[table].columns) == list(TABLES[table])


@pytest.mark.parametrize(
    "text",
    ["date,time,other\n2025-01-10,00:00,60\n", "date,time,heartRate\n2025-01-10,00:00,abc\n"],
    ids=["missing column", "text instead of a number"],
)
def test_unexpected_format_is_explained_without_values(text: str) -> None:
    with pytest.raises(ExportError) as error:
        read_export(make_zip(FILES | {"HEARTRATE_AUTO": text}))

    assert str(error.value) == "The HEARTRATE_AUTO file does not have the expected format."
    assert error.value.__suppress_context__


def test_huge_file_inside_a_small_zip_is_refused(
    export: SyntheticExport, monkeypatch: pytest.MonkeyPatch
) -> None:
    buffer = BytesIO()
    export.write_zip(buffer)
    monkeypatch.setattr("strapsight.ingest.export.MAX_TABLE_BYTES", 1000)

    with pytest.raises(ExportError, match="too large"):
        read_export(buffer)
