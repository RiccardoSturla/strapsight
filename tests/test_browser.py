"""The browser version gives the same answers as the server."""

import json
import subprocess
import sys
from io import BytesIO
from zipfile import ZipFile

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from strapsight.api import browser
from strapsight.api.app import create_app
from strapsight.api.browser import answer, condense
from strapsight.ingest.export import TABLES, read_export
from strapsight.synthetic import Person, make_export

SETTINGS = {"home_zone": "Europe/Berlin", "sleep_target": 7.5}
PASSWORD = "correct horse"


@pytest.fixture(scope="module")
def archive() -> bytes:
    buffer = BytesIO()
    make_export(Person(days=40, trip=None)).write_zip(buffer, PASSWORD)
    return buffer.getvalue()


@pytest.fixture(scope="module")
def server() -> TestClient:
    return TestClient(create_app("private"), base_url="http://localhost:8000")


def test_export_gives_the_same_report_as_the_server(server: TestClient, archive: bytes) -> None:
    data = {"settings": json.dumps(SETTINGS), "password": PASSWORD}
    expected = server.post("/api/analyses", data=data, files={"file": ("x.zip", archive)}).json()

    assert expected["status"] == "ok"
    assert json.loads(answer(json.dumps(SETTINGS), archive, PASSWORD)) == expected


def test_demo_is_the_same_as_on_the_server(server: TestClient) -> None:
    preferences = {"free_weekdays": [4, 5]}

    expected = server.post("/api/demo", json=preferences).json()
    assert json.loads(answer(json.dumps(preferences))) == expected


@pytest.mark.parametrize(
    ("settings", "password", "message"),
    [
        (SETTINGS, "wrong-secret", "password"),
        (SETTINGS, "", "password"),
        (SETTINGS | {"home_zone": "Secret/Place"}, PASSWORD, "home_zone: "),
    ],
)
def test_problems_are_explained_without_what_was_sent(
    archive: bytes, settings: dict[str, object], password: str, message: str
) -> None:
    detail = json.loads(answer(json.dumps(settings), archive, password))["detail"]

    assert message in detail
    assert "secret" not in detail.lower()


def test_what_is_kept_gives_the_same_report_without_the_password(archive: bytes) -> None:
    kept = condense(archive, PASSWORD)

    assert isinstance(kept, bytes)
    settings = json.dumps(SETTINGS)
    assert answer(settings, kept) == answer(settings, archive, PASSWORD)


def test_only_the_columns_of_the_analysis_are_kept(archive: bytes) -> None:
    kept = condense(archive, PASSWORD)

    assert isinstance(kept, bytes)
    with ZipFile(BytesIO(kept)) as file:
        columns = {
            name.split("/")[0]: file.read(name).decode().splitlines()[0].split(",")
            for name in file.namelist()
        }
    assert columns.keys() == TABLES.keys()  # USER is not one of them
    assert all(set(columns[table]) == set(TABLES[table]) for table in TABLES)
    original = read_export(BytesIO(archive), PASSWORD)
    for table, frame in read_export(BytesIO(kept)).items():
        pd.testing.assert_frame_equal(frame, original[table])


def test_nothing_is_kept_with_a_wrong_password(archive: bytes) -> None:
    problem = condense(archive, "wrong-secret")

    assert isinstance(problem, str)
    assert "password" in json.loads(problem)["detail"]


def test_unexpected_error_does_not_quote_the_data(
    archive: bytes, monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]
) -> None:
    def fail(*_: object) -> None:
        raise ValueError("heart rate 61 on 2025-08-05")

    monkeypatch.setattr(browser, "analyse_export", fail)
    text = answer(json.dumps(SETTINGS), archive, PASSWORD)

    for output in (text, *capfd.readouterr()):
        assert "heart rate" not in output
    assert json.loads(text) == {"detail": "The analysis failed unexpectedly."}


def test_server_libraries_are_not_needed() -> None:
    code = (
        "import sys, strapsight.api.browser; "
        "sys.exit(any(name in sys.modules for name in ('fastapi', 'starlette', 'uvicorn')))"
    )
    assert subprocess.run([sys.executable, "-c", code], check=False).returncode == 0
