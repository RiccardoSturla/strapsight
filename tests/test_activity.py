import numpy as np
import pandas as pd
import pytest

from strapsight.ingest.dates import DateShift
from strapsight.metrics.activity import ActiveWeek, active_week
from strapsight.result import NotCalculable
from strapsight.timeline import Timeline


def timeline_of(days: int = 21) -> Timeline:
    """Every day: 20 minutes at 100 steps, an hour at 99, and a ride of 30 minutes on Mondays."""
    index = pd.date_range("2025-01-06", periods=days * 1440, freq="min", tz="UTC")
    hour = np.asarray(index.hour)
    brisk = (hour == 9) & (np.asarray(index.minute) < 20)
    ride = (hour == 18) & (np.asarray(index.minute) < 30) & (np.asarray(index.day_of_week) == 0)
    minutes = pd.DataFrame(
        {
            "state": "awake",
            "steps": np.select([brisk, hour == 12], [100.0, 99.0], 0.0),
            "workout": ride,
            "utc_offset": 0.0,
        },
        index=index,
    )
    return Timeline(minutes, pd.DataFrame(), DateShift(0, 0, 0, None), 0, 1, 0)


def result_of(timeline: Timeline) -> ActiveWeek:
    result = active_week(timeline)
    assert isinstance(result, ActiveWeek)
    return result


def test_brisk_walks_and_workouts_count_once() -> None:
    timeline = timeline_of()
    result = result_of(timeline)
    assert (result.value, result.workout, result.usual) == (7 * 20 + 30, 30, 170)
    assert result.weeks.tolist() == [170, 170, 170]
    assert (result.reached, result.known_weeks) == (3, 3)
    assert result.weeks.index[-1] == pd.Timestamp("2025-01-26")

    timeline.minutes.loc[timeline.minutes["workout"], "steps"] = 150
    assert result_of(timeline).value == 170


def test_weeks_with_missing_days_are_left_out() -> None:
    timeline = timeline_of()
    timeline.minutes.loc[timeline.minutes.index[7 * 1440 : 10 * 1440], "state"] = "unknown"
    result = result_of(timeline)
    assert result.weeks.isna().tolist() == [False, True, False]
    assert (result.reached, result.known_weeks) == (2, 2)

    timeline.minutes.loc[timeline.minutes.index[-3 * 1440 :], "state"] = "unknown"
    reason = "4 of 5 complete days in the last week needed"
    assert active_week(timeline) == NotCalculable(reason)


@pytest.mark.parametrize("days", [1, 6])
def test_a_short_recording_is_explained(days: int) -> None:
    assert isinstance(active_week(timeline_of(days)), NotCalculable)


def test_without_steps_there_is_no_result() -> None:
    timeline = timeline_of()
    timeline.minutes["steps"] = np.nan
    assert active_week(timeline) == NotCalculable("no steps in the export")
