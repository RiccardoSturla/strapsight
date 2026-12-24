import json
import logging
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from io import BytesIO
from pathlib import Path
from typing import Any
from zipfile import ZIP_STORED, ZipFile

import pytest
from fastapi.testclient import TestClient

from strapsight.api import app as app_module
from strapsight.api.__main__ import mode_from_environment
from strapsight.api.app import create_app
from strapsight.api.upload import Upload
from strapsight.synthetic import DEMO_PERSON, Person, make_export

PASSWORD = "correct horse"
SETTINGS = {"home_zone": "Europe/Berlin"}


@pytest.fixture(scope="module")
def demo() -> TestClient:
    return TestClient(create_app("demo"))


@pytest.fixture(scope="module")
def private() -> TestClient:
    return TestClient(create_app("private"), base_url="http://localhost:8000")


@pytest.fixture(scope="module")
def archive() -> bytes:
    buffer = BytesIO()
    make_export(DEMO_PERSON).write_zip(buffer, PASSWORD)
    return buffer.getvalue()


@pytest.fixture(scope="module")
def small_archive() -> bytes:
    buffer = BytesIO()
    make_export(Person(days=20, trip=None)).write_zip(buffer)
    return buffer.getvalue()


def send(
    client: TestClient,
    archive: bytes,
    settings: dict[str, Any] | None = None,
    password: str | None = None,
) -> Any:
    data = {"settings": json.dumps(settings or SETTINGS)}
    if password:
        data["password"] = password
    return client.post("/api/analyses", data=data, files={"file": ("my-export.zip", archive)})


def strict_json(text: str) -> Any:
    """Parse JSON as a browser does: NaN is not valid."""

    def refuse(constant: str) -> None:
        raise AssertionError(f"{constant} is not JSON")

    return json.loads(text, parse_constant=refuse)


# Modes


def test_demo_has_no_way_to_upload(demo: TestClient, small_archive: bytes) -> None:
    assert demo.get("/api/config").json()["mode"] == "demo"
    # 405 when the built interface is there: its files can only be read
    assert send(demo, small_archive).status_code in (404, 405)
    assert "/api/analyses" not in demo.get("/openapi.json").json()["paths"]


@pytest.mark.parametrize("value", [None, "", "Private", "true", "privat"])
def test_wrong_configuration_starts_the_demo(
    value: str | None, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("STRAPSIGHT_MODE", raising=False)
    if value is not None:
        monkeypatch.setenv("STRAPSIGHT_MODE", value)
    assert mode_from_environment() == "demo"

    monkeypatch.setenv("STRAPSIGHT_MODE", "private")
    assert mode_from_environment() == "private"


# Results


def test_demo_report_has_every_metric(demo: TestClient) -> None:
    report = strict_json(demo.post("/api/demo", json={}).text)

    metrics = ["regularity", "social_jet_lag", "sleep_debt", "rhythm", "rhythm_with_workouts"]
    assert [report[metric]["status"] for metric in metrics] == ["ok"] * 5
    assert len(report["nights"]) > 340
    assert 0.6 < report["rhythm"]["explained"] < 0.9  # one wave is not the whole story
    assert report["sleep_debt"]["trend"][0]["value"] is None  # too early for 14 days
    assert date.fromisoformat(report["nights"][0]["date"]) == date(2025, 8, 5)


def test_upload_gives_the_same_report_as_the_demo(
    demo: TestClient, private: TestClient, archive: bytes
) -> None:
    uploaded = send(
        private, archive, SETTINGS | {"age": 34, "height": 178, "weight": 82}, password=PASSWORD
    )

    assert uploaded.status_code == 200
    assert strict_json(uploaded.text) == demo.post("/api/demo", json={}).json()


def test_age_is_used_only_if_given(private: TestClient, archive: bytes) -> None:
    without = send(private, archive, password=PASSWORD).json()["body_age"]
    with_age = send(private, archive, SETTINGS | {"age": 50}, password=PASSWORD).json()["body_age"]

    assert (without["age"], without["body_age"]) == (None, None)
    assert without["difference"] == with_age["difference"]
    assert with_age["body_age"]["value"] == pytest.approx(50 + with_age["difference"]["value"])


def test_weight_needs_the_height(private: TestClient, archive: bytes) -> None:
    def habits(**body: float) -> list[str]:
        report = send(private, archive, SETTINGS | body, password=PASSWORD).json()
        return [part["habit"] for part in report["body_age"]["parts"]]

    assert "weight" not in habits(weight=82)
    assert "weight" in habits(weight=82, height=178)


def test_preferences_change_the_report(demo: TestClient) -> None:
    preferences = {
        "free_weekdays": [4, 5],
        "holidays": [{"first": "2025-11-03", "last": "2025-11-05"}],
        "sleep_target": 7.5,
        "first_day": "2025-10-01",
        "last_day": "2025-12-10",
    }
    report = demo.post("/api/demo", json=preferences).json()
    free = [night["date"] for night in report["social_jet_lag"]["nights"] if night["free"]]

    assert {"2025-11-03", "2025-11-04", "2025-11-05"} <= set(free)
    assert {date.fromisoformat(day).weekday() for day in free} == {0, 1, 2, 4, 5}
    assert report["sleep_debt"]["target"] == 7.5
    assert report["nights"][0]["date"] >= "2025-10-01"
    assert report["nights"][-1]["date"] <= "2025-12-10"


def test_missing_results_come_with_a_reason(private: TestClient, small_archive: bytes) -> None:
    report = send(private, small_archive).json()
    assert report["status"] == "ok"
    assert report["social_jet_lag"]["status"] == "not_calculable"
    assert "needed" in report["social_jet_lag"]["reason"]

    empty = send(private, small_archive, SETTINGS | {"first_day": "2030-01-01"})
    assert empty.status_code == 200
    assert empty.json()["status"] == "not_calculable"


# Invalid requests


@pytest.mark.parametrize("password", [None, "wrong-secret"])
def test_wrong_password_is_explained(
    private: TestClient, archive: bytes, password: str | None
) -> None:
    response = send(private, archive, password=password)

    assert response.status_code == 422
    assert "password" in response.json()["detail"]
    assert "wrong-secret" not in response.text


def test_file_that_is_not_an_export_is_explained(private: TestClient) -> None:
    assert "not a valid ZIP" in send(private, b"hello").json()["detail"]


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"home_zone": "Secret/Place"}, "home_zone"),
        ({"home_zone": "../secret"}, "home_zone"),
        ({"sleep_target": 99.25}, "sleep_target"),
        ({"free_weekdays": [99]}, "free_weekdays"),
        ({"age": 199}, "age"),
        ({"holidays": [{"first": "2025-02-02", "last": "2025-01-01"}]}, "holidays"),
    ],
)
def test_invalid_setting_is_named_but_not_repeated(
    private: TestClient, small_archive: bytes, change: dict[str, Any], field: str
) -> None:
    response = send(private, small_archive, SETTINGS | change)

    assert response.status_code == 422
    assert field in response.json()["detail"]
    assert not any(text in response.text.lower() for text in ("secret", "99", "2025"))


def test_incomplete_forms_are_refused(private: TestClient, small_archive: bytes) -> None:
    file = {"file": ("export.zip", small_archive)}
    broken = {"content-type": "multipart/form-data"}

    assert private.post("/api/analyses", files=file).status_code == 422  # no home zone
    assert private.post("/api/analyses", files={"other": b"x"}).status_code == 400
    assert private.post("/api/analyses", json={}).status_code == 415
    assert private.post("/api/analyses", content=b"x", headers=broken).status_code == 400


def test_large_upload_is_refused(
    private: TestClient, small_archive: bytes, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("strapsight.api.upload.MAX_UPLOAD_BYTES", 10_000)

    assert send(private, small_archive).status_code == 413


# Privacy


_writes: list[str] | None = None


def _record_writes(event: str, arguments: tuple[Any, ...]) -> None:
    if _writes is not None and event == "open":
        path, mode, flags = arguments
        writing = any(letter in mode for letter in "wax+") if mode else flags & 0b11
        if writing:
            _writes.append(str(path))


sys.addaudithook(_record_writes)  # cannot be removed, but does nothing outside `writes()`


@contextmanager
def writes() -> Iterator[list[str]]:
    """Record every file that Python opens for writing."""
    global _writes
    found: list[str] = []
    _writes = found
    try:
        yield found
    finally:
        _writes = None


def test_upload_is_never_written_to_disk(
    private: TestClient, small_archive: bytes, tmp_path: Path
) -> None:
    buffer = BytesIO(small_archive)
    with ZipFile(buffer, "a", ZIP_STORED) as file:
        file.writestr("padding.bin", bytes(3 * 1024 * 1024))  # over 1 MB it would go to disk
    send(private, small_archive)  # modules loaded for the first time may write a cache

    with writes() as found:
        (tmp_path / "control").write_text("the recorder works")
        response = send(private, buffer.getvalue())

    assert response.status_code == 200
    assert found == [str(tmp_path / "control")]


@pytest.mark.parametrize("settings", [SETTINGS, {"home_zone": "Nowhere"}])
def test_upload_is_released_after_the_answer(
    private: TestClient,
    small_archive: bytes,
    settings: dict[str, Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    received = []
    original = app_module._analyse_upload

    def spy(upload: Upload) -> Any:
        received.append(upload.file)
        return original(upload)

    monkeypatch.setattr(app_module, "_analyse_upload", spy)
    send(private, small_archive, settings)

    assert [file.closed for file in received] == [True]


def test_unexpected_error_is_logged_without_its_text(
    private: TestClient,
    small_archive: bytes,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    capfd: pytest.CaptureFixture[str],
) -> None:
    def fail(*_: object) -> None:
        raise ValueError("heart rate 61 on 2025-08-05")

    monkeypatch.setattr(app_module, "analyse_export", fail)
    response = send(private, small_archive)

    assert response.status_code == 500
    assert "Unexpected ValueError at test_api.py" in caplog.text
    for text in (response.text, caplog.text, *capfd.readouterr()):
        assert "heart rate" not in text


def test_nothing_about_the_request_is_logged(
    private: TestClient,
    archive: bytes,
    caplog: pytest.LogCaptureFixture,
    capfd: pytest.CaptureFixture[str],
) -> None:
    caplog.set_level(logging.DEBUG)
    caplog.set_level(logging.WARNING, logger="httpx2")  # the test client, not the app
    send(private, archive, password=PASSWORD)
    send(private, archive, SETTINGS | {"home_zone": "Secret/Place"}, "wrong-secret")

    for text in (caplog.text, *capfd.readouterr()):
        for value in (PASSWORD, "wrong-secret", "my-export", "Berlin", "Secret/Place", "2025"):
            assert value not in text


def test_private_mode_answers_only_to_local_names(private: TestClient) -> None:
    assert private.get("/api/config", headers={"host": "127.0.0.1:8000"}).status_code == 200
    assert private.get("/api/config", headers={"host": "evil.example"}).status_code == 400


def test_answers_are_not_cached_and_pages_load_nothing_from_outside(demo: TestClient) -> None:
    response = demo.get("/api/config")

    assert response.headers["cache-control"] == "no-store"
    assert response.headers["content-security-policy"].startswith("default-src 'self';")
    assert demo.get("/docs").status_code == demo.get("/redoc").status_code == 404


def test_interface_is_served_with_the_same_protection(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / "index.html").write_text("<title>Strapsight</title>")
    monkeypatch.setattr(app_module, "WEB_FOLDER", tmp_path)
    client = TestClient(create_app("demo"))
    page = client.get("/")

    assert "Strapsight" in page.text
    assert page.headers["content-security-policy"].startswith("default-src 'self';")
    assert client.get("/api/config").status_code == 200
    assert client.get("/../pyproject.toml").status_code == 404
