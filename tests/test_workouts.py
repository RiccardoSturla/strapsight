from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import pytest

from strapsight.ingest.dates import DateShift
from strapsight.metrics.workouts import LEAD, TRAIL, WorkoutLog, workout_log
from strapsight.result import NotCalculable
from strapsight.synthetic import Person, make_export
from strapsight.timeline import Timeline, build_timeline
from tests.conftest import read

DAYS = 24


def timeline_of(workouts: list[tuple[str, float, int]]) -> Timeline:
    """Heart rate is 60, and 100 plus the number of the day during workouts."""
    index = pd.date_range("2025-01-06", periods=DAYS * 1440, freq="min", tz="UTC")
    start = pd.to_datetime([row[0] for row in workouts], utc=True)
    table = pd.DataFrame(
        {
            "start": start,
            "end": start + pd.to_timedelta([row[1] for row in workouts], unit="min"),
            "type": [row[2] for row in workouts],
        }
    )
    rate = pd.Series(60.0, index=index)
    for number, (begin, end) in enumerate(zip(table["start"], table["end"], strict=True)):
        rate[(index >= begin.floor("min")) & (index < end)] = 100.0 + number
    minutes = pd.DataFrame({"heart_rate": rate, "utc_offset": 120.0}, index=index)
    return Timeline(minutes, pd.DataFrame(), DateShift(0, 0, 0, None), 0, 1, 0, table)


def log_of(timeline: Timeline) -> WorkoutLog:
    log = workout_log(timeline)
    assert isinstance(log, WorkoutLog)
    return log


def daily(count: int, kind: int = 1, minutes: float = 30) -> list[tuple[str, float, int]]:
    days = pd.date_range("2025-01-07", periods=count)
    return [(f"{day:%Y-%m-%d} 17:00", minutes, kind) for day in days]


def test_a_workout_is_cut_out_with_its_margins() -> None:
    timeline = timeline_of([("2025-01-08 17:00:20", 30.5, 9)])
    timeline.minutes.loc["2025-01-08 17:20", "heart_rate"] = 150
    log = log_of(timeline)
    row = log.workouts.iloc[0]

    assert row["start"] == pd.Timestamp("2025-01-08 19:00:20")  # local time
    assert (row["type"], row["minutes"], row["peak"]) == (9, 30.5, 150)
    assert row["heart_rate"] == pytest.approx((30 * 100 + 150) / 31)
    assert row["fall"] == 40
    curve = log.curves[0]
    assert len(curve) == LEAD + 31 + TRAIL
    assert (curve[LEAD - 1], curve[LEAD], curve[LEAD + 30], curve[LEAD + 31]) == (60, 100, 100, 60)


def test_missing_heart_rate_gives_no_numbers() -> None:
    timeline = timeline_of(daily(2))
    timeline.minutes.loc["2025-01-07 17:05":"2025-01-07 17:25", "heart_rate"] = np.nan
    timeline.minutes.loc["2025-01-08 17:30":"2025-01-08 17:40", "heart_rate"] = np.nan
    log = log_of(timeline)

    assert log.workouts["heart_rate"].isna().tolist() == [True, False]
    assert log.workouts["fall"].isna().tolist() == [False, True]


def test_workouts_at_the_edges_keep_their_length() -> None:
    log = log_of(timeline_of([("2025-01-06 00:00", 20, 1), ("2025-01-29 23:50", 10, 1)]))

    assert [len(curve) for curve in log.curves] == [LEAD + 20 + TRAIL, LEAD + 10 + TRAIL]
    assert np.isnan(log.curves[0][:LEAD]).all()
    assert np.isnan(log.curves[1][-TRAIL:]).all()
    assert np.isnan(log.workouts["fall"].iloc[1])


def test_usual_range_needs_ten_long_workouts_of_one_type() -> None:
    log = log_of(timeline_of(daily(11)))
    [usual] = log.usual
    assert (usual.type, usual.workouts, usual.minutes) == (1, 11, 30)
    assert (usual.low, usual.high) == (101, 109)

    assert log_of(timeline_of(daily(9))).usual == []
    assert log_of(timeline_of(daily(11, minutes=9))).usual == []
    mixed = daily(6) + [(f"2025-01-{day} 08:00", 30.0, 2) for day in range(20, 26)]
    assert log_of(timeline_of(mixed)).usual == []


def test_without_workouts_there_is_a_reason() -> None:
    assert workout_log(timeline_of([])) == NotCalculable("no workout in the recording")


def test_a_generated_person_gives_back_type_length_and_fall() -> None:
    person = Person(
        days=70, trip=None, varied_workouts=True, heart_rate_lag=2.5, heart_rate_noise_sd=0.5
    )
    timeline = build_timeline(read(make_export(person)), ZoneInfo(person.home_zone))
    assert isinstance(timeline, Timeline)
    table = log_of(timeline).workouts

    assert set(table["type"]) == {1, 2, 3}
    assert table["minutes"].between(30, 70).all()
    number = (table["start"].dt.normalize() - pd.Timestamp(person.first_day)).dt.days // 3
    effort = table["type"].map({1: 55, 2: 70, 3: 35}) + 9 * np.sin(5.0 * number)
    # Three minutes pass between the last minute of the workout and the one compared with it
    expected = effort * (1 - np.exp(-3 / person.heart_rate_lag))
    assert (table["fall"] - expected).abs().max() < 4
