from dataclasses import replace
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import pytest

from strapsight.ingest.dates import DateShift
from strapsight.metrics.sleeping_heart_rate import NightDetails, UsualHeartRate, night_details
from strapsight.result import NotCalculable
from strapsight.timeline import Timeline, build_timeline


def timeline_of(levels: list[float]) -> Timeline:
    """Nights of 7 hours around a level: 5 beats less in the third hour, awake in the last one."""
    index = pd.date_range("2025-01-06", periods=len(levels) * 1440, freq="min", tz="UTC")
    hour = np.asarray(index.hour)
    level = np.repeat(levels, 1440)
    minutes = pd.DataFrame(
        {
            "state": np.where(hour < 6, "asleep", "awake"),
            "stage": np.select([hour < 2, hour < 6, hour < 7], ["LIGHT", "DEEP", "WAKE"], ""),
            "heart_rate": np.select([hour == 2, hour < 6], [level - 5, level], 80.0),
        },
        index=index,
    )
    starts = index[::1440]
    nights = pd.DataFrame(
        {"start": starts, "end": starts + pd.Timedelta(hours=7), "away": False},
        index=starts.tz_localize(None),
    )
    return Timeline(minutes, nights, DateShift(0, 0, 0, None), 0, 1, 0)


def usual_of(details: NightDetails) -> UsualHeartRate:
    assert isinstance(details.usual, UsualHeartRate)
    return details.usual


def test_a_night_is_described_from_the_inside() -> None:
    details = night_details(timeline_of([50.0] * 20))
    night = details.summary.iloc[0]

    assert night["heart_rate"] == pytest.approx(50 - 5 / 6)  # the hour awake does not count
    assert night["lowest"] == 45
    assert 2 < night["lowest_hour"] < 3
    assert details.stages[0] == [("LIGHT", 120), ("DEEP", 240), ("WAKE", 60)]
    assert details.curves.shape == (20, 42)
    assert details.curves.iloc[0, -1] == 80


def test_usual_range_covers_most_nights_at_home() -> None:
    timeline = timeline_of(list(np.linspace(40, 60, 21)))
    usual = usual_of(night_details(timeline))
    shift = 5 / 6

    expected = (42 - shift, 50 - shift, 58 - shift)
    assert (usual.low, usual.middle, usual.high) == pytest.approx(expected)
    assert usual.curve.iloc[0].tolist() == pytest.approx([42, 58])
    assert usual.curve.iloc[15].tolist() == pytest.approx([37, 53])

    timeline.nights.loc[timeline.nights.index[:7], "away"] = True
    assert usual_of(night_details(timeline)).nights == 14


def test_nights_without_enough_records_have_no_mean() -> None:
    timeline = timeline_of([50.0] * 20)
    first = timeline.minutes.index[: 4 * 60]
    timeline.minutes.loc[first, "heart_rate"] = np.nan
    details = night_details(timeline)

    assert details.summary.iloc[0].isna().all()
    assert usual_of(details).nights == 19

    timeline.minutes["heart_rate"] = np.nan
    reason = "0 of 14 nights with heart rate needed"
    assert night_details(timeline).usual == NotCalculable(reason)


def test_sparse_records_are_enough() -> None:
    timeline = timeline_of([50.0] * 20)
    timeline.minutes.loc[np.arange(len(timeline.minutes)) % 5 != 0, "heart_rate"] = np.nan
    details = night_details(replace(timeline, recording_interval=5))
    assert details.summary["heart_rate"].notna().all()


def test_stages_of_the_export_are_recovered(tables: dict[str, pd.DataFrame]) -> None:
    timeline = build_timeline(tables, ZoneInfo("Europe/Berlin"))
    assert isinstance(timeline, Timeline)
    totals = pd.DataFrame(
        [
            pd.DataFrame(night, columns=["stage", "minutes"]).groupby("stage")["minutes"].sum()
            for night in night_details(timeline).stages
        ],
        index=timeline.nights.index,
    )
    sleep = tables["SLEEP"].set_index(pd.to_datetime(tables["SLEEP"]["date"]))
    expected = sleep.loc[totals.index]
    assert (totals["DEEP"] == expected["deepSleepTime"]).all()
    assert (totals["REM"] == expected["REMTime"]).all()
    assert (totals["WAKE"] == expected["wakeTime"]).all()
