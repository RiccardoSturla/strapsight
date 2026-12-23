from dataclasses import replace
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import pytest

from strapsight.ingest.export import read_export
from strapsight.synthetic import Night, Person, SyntheticExport, Trip, make_export
from tests.conftest import read

AUTUMN_CHANGE = "2025-10-26"
SPRING_CHANGE = "2025-03-30"


def file_text(export: SyntheticExport, table: str) -> str:
    return next(text for name, text in export.files.items() if name.startswith(f"{table}/"))


def written_minutes(night: Night, zone: str, shift_days: int) -> pd.DataFrame:
    """Return the labels a night should have in SLEEP_MINUTE."""
    index = pd.date_range(night.start, night.end, freq="min", inclusive="left")
    local = index.tz_convert(ZoneInfo(zone)).tz_localize(None) + pd.Timedelta(days=shift_days)
    return pd.DataFrame({"date": local.strftime("%Y-%m-%d"), "time": local.strftime("%H:%M")})


def test_folder_and_protected_zip_hold_the_same_data(
    export: SyntheticExport, tables: dict[str, pd.DataFrame], tmp_path: Path
) -> None:
    export.write_folder(tmp_path)

    for table, frame in read_export(tmp_path).items():
        assert frame.equals(tables[table])


def test_same_seed_gives_the_same_files() -> None:
    person = Person(days=5, trip=None)

    assert make_export(person, seed=1).files == make_export(person, seed=1).files
    assert make_export(person, seed=1).files != make_export(person, seed=2).files


def test_files_start_with_a_byte_order_mark_and_escape_quotes(
    export: SyntheticExport, tmp_path: Path
) -> None:
    export.write_folder(tmp_path)

    assert all(path.read_bytes().startswith(b"\xef\xbb\xbf") for path in tmp_path.rglob("*.csv"))
    assert '"[{\\"start\\":' in file_text(export, "SLEEP")


@pytest.mark.parametrize("shift_days", [0, 1])
def test_sleep_files_agree_once_the_date_shift_is_removed(shift_days: int) -> None:
    person = Person(days=21, trip=None)
    export = make_export(person, sleep_minute_shift_days=shift_days)
    tables = read(export)
    sleep = tables["SLEEP"].set_index("date")
    nights = [night for night in export.nights if night.recorded]

    assert len(nights) > 15
    for night in nights:
        expected = written_minutes(night, person.home_zone, shift_days)
        stages = expected.merge(tables["SLEEP_MINUTE"], how="left")["stage"]
        row = sleep.loc[night.wake_date.isoformat()]
        assert stages.value_counts().to_dict() == {
            "LIGHT": row["shallowSleepTime"],
            "DEEP": row["deepSleepTime"],
            "REM": row["REMTime"],
            "WAKE": row["wakeTime"],
        }


def test_hr_in_the_sleep_file_belongs_to_the_wrong_day(
    export: SyntheticExport, tables: dict[str, pd.DataFrame]
) -> None:
    header, *lines = file_text(export, "SLEEP_MINUTE").splitlines()
    sleep = pd.DataFrame([line.split(",") for line in lines], columns=header.split(","))
    as_written = sleep.merge(tables["HEARTRATE_AUTO"], on=["date", "time"])

    assert (as_written["hr"].astype(int) == as_written["heartRate"]).all()

    true_dates = pd.to_datetime(sleep["date"]) - pd.Timedelta(days=1)
    corrected = sleep.assign(date=true_dates.dt.strftime("%Y-%m-%d")).merge(
        tables["HEARTRATE_AUTO"], on=["date", "time"]
    )
    corrected = corrected[corrected["hr"] != ""]
    assert (corrected["hr"].astype(int) == corrected["heartRate"]).mean() < 0.2


def test_nights_without_the_strap_have_zero_durations(
    export: SyntheticExport, tables: dict[str, pd.DataFrame]
) -> None:
    sleep = tables["SLEEP"].set_index("date")
    missing = [night.wake_date.isoformat() for night in export.nights if not night.recorded]

    assert missing
    durations = ["deepSleepTime", "shallowSleepTime", "REMTime", "wakeTime"]
    assert (sleep.loc[missing, durations] == 0).all(axis=None)


def test_autumn_clock_change_writes_the_extra_hour_as_24(
    tables: dict[str, pd.DataFrame],
) -> None:
    heart_rate = tables["HEARTRATE_AUTO"]
    extra = heart_rate[heart_rate["time"] >= "24"]

    assert extra["date"].unique().tolist() == [AUTUMN_CHANGE]
    assert extra["time"].tolist() == [f"24:{minute:02d}" for minute in range(60)]


def test_spring_clock_change_skips_an_hour_in_the_morning() -> None:
    person = Person(
        first_day=date(2025, 3, 29),
        days=3,
        trip=None,
        missing_night_share=0,
        evening_charge_share=0,
    )
    heart_rate = read(make_export(person))["HEARTRATE_AUTO"]
    hours = heart_rate.loc[heart_rate["date"] == SPRING_CHANGE, "time"].str[:2]

    assert sorted(set(range(24)) - set(hours.astype(int))) == [11]
    assert len(hours) == 23 * 60


def test_sleep_file_uses_the_new_time_on_the_evening_of_the_autumn_change(
    export: SyntheticExport, tables: dict[str, pd.DataFrame]
) -> None:
    night = next(n for n in export.nights if n.wake_date == date(2025, 10, 27))
    expected = written_minutes(night, export.person.home_zone, shift_days=1)

    assert night.recorded
    assert len(expected.merge(tables["SLEEP_MINUTE"])) == len(expected)
    assert (tables["SLEEP_MINUTE"]["time"] < "24").all()


def test_minute_labels_are_unique(tables: dict[str, pd.DataFrame]) -> None:
    for table in ("HEARTRATE_AUTO", "SLEEP_MINUTE", "ACTIVITY_MINUTE"):
        assert not tables[table].duplicated(["date", "time"]).any()


@pytest.mark.parametrize("zone", ["America/New_York", "Asia/Tokyo"])
def test_trip_changes_the_local_time_of_nights(zone: str) -> None:
    trip = Trip(date(2025, 9, 3), date(2025, 9, 10), zone)
    person = Person(first_day=date(2025, 9, 1), days=14, trip=trip, missing_night_share=0)
    export = make_export(person, sleep_minute_shift_days=0)
    sleep_minutes = read(export)["SLEEP_MINUTE"]
    away = [n for n in export.nights if trip.departure < n.wake_date < trip.back]

    assert len(away) >= 5
    for night in away:
        assert len(written_minutes(night, zone, 0).merge(sleep_minutes)) == (
            night.end - night.start
        ) / timedelta(minutes=1)


def test_no_night_overlaps_a_change_of_zone(export: SyntheticExport) -> None:
    trip = export.person.trip
    assert trip
    for day in (trip.departure, trip.back):
        travel = datetime.combine(day, time(16), UTC)
        assert not any(night.start <= travel < night.end for night in export.nights)


def test_true_values_can_be_recovered(
    export: SyntheticExport, tables: dict[str, pd.DataFrame]
) -> None:
    person = export.person
    heart_rate = tables["HEARTRATE_AUTO"]
    clock = heart_rate["time"].str.split(":", expand=True).astype(int)
    hour = (clock[0] + clock[1] / 60).to_numpy()
    rest = (hour < 16.5) | (hour >= 17.25)  # outside the simulated workouts
    angle = 2 * np.pi * hour[rest] / 24
    design = np.column_stack([np.ones(angle.size), np.cos(angle), np.sin(angle)])
    mean, cosine, sine = np.linalg.lstsq(design, heart_rate["heartRate"].to_numpy()[rest])[0]

    assert mean == pytest.approx(person.heart_rate_mean, abs=0.2)
    assert np.hypot(cosine, sine) == pytest.approx(person.heart_rate_amplitude, abs=0.3)
    peak_hour = np.arctan2(sine, cosine) * 24 / (2 * np.pi) % 24
    assert peak_hour == pytest.approx(person.heart_rate_peak_hour, abs=0.2)


def test_free_day_delay_can_be_recovered() -> None:
    person = replace(Person(), trip=None, days=70)
    midpoints: dict[bool, list[float]] = {True: [], False: []}
    for night in make_export(person).nights:
        midpoint = (night.start + (night.end - night.start) / 2).astimezone(
            ZoneInfo(person.home_zone)
        )
        midpoints[night.wake_date.weekday() >= 5].append(midpoint.hour + midpoint.minute / 60)

    delay = np.mean(midpoints[True]) - np.mean(midpoints[False])
    assert delay == pytest.approx(person.free_day_delay_hours, abs=0.35)


def test_commute_and_waking_up_raise_heart_rate() -> None:
    person = Person(
        days=28, trip=None, awake_heart_rate=10, commute_hours=(9.0,), heart_rate_amplitude=0
    )
    heart_rate = read(make_export(person))["HEARTRATE_AUTO"]
    weekend = pd.to_datetime(heart_rate["date"]).dt.day_of_week >= 5

    def mean(start: str, end: str, days: pd.Series[bool]) -> float:
        inside = heart_rate["time"].between(start, end, inclusive="left")
        return float(heart_rate.loc[inside & days, "heartRate"].mean())

    assert mean("03:00", "04:00", weekend) == pytest.approx(66, abs=1)
    assert mean("11:00", "13:00", weekend) == pytest.approx(76, abs=1)
    assert mean("09:00", "09:30", ~weekend) == pytest.approx(76 + 18, abs=1)
    assert mean("09:35", "10:00", ~weekend) == pytest.approx(76, abs=1)
