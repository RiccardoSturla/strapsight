from dataclasses import replace
from datetime import date

import numpy as np
import pandas as pd

from strapsight.recap import Recap, make_recap
from strapsight.timeline import Timeline
from tests.test_social_jet_lag import nights_of


def timeline_of(rate: float, steps: float, interval: int = 1) -> Timeline:
    """Five nights around different midpoints, and one day of records."""
    index = pd.date_range("2025-01-06", periods=1440 // interval, freq=f"{interval}min", tz="UTC")
    minutes = pd.DataFrame({"heart_rate": rate, "steps": steps}, index=index)
    timeline = nights_of([3.0, 5.0, 2.0, 9.0, 3.0])
    return replace(timeline, minutes=minutes, recording_interval=interval)


def recap_of(timeline: Timeline, lowest: float = np.nan) -> Recap:
    """The third night has a `lowest` heart rate, the others 50."""
    rates = pd.Series(50.0 if lowest == lowest else np.nan, index=timeline.nights.index)
    rates.iloc[2] = lowest
    return make_recap(timeline, rates)


def test_beats_and_steps_are_counted() -> None:
    recap = recap_of(timeline_of(60.0, 10.0))
    assert (recap.heart_beats, recap.recorded_hours, recap.steps) == (86_400, 24, 14_400)

    assert (recap.workouts, recap.workout_hours, recap.longest_workout) == (0, 0, 0)

    sparse = recap_of(timeline_of(60.0, 0.0, interval=5))
    assert (sparse.heart_beats, sparse.recorded_hours) == (86_400, 24)


def test_workouts_are_counted() -> None:
    start = pd.to_datetime(["2025-01-06 10:00", "2025-01-07 10:00"], utc=True)
    end = start + pd.to_timedelta([30, 90], unit="min")
    workouts = pd.DataFrame({"start": start, "end": end, "type": 1})
    recap = recap_of(replace(timeline_of(60.0, 10.0), workouts=workouts))
    assert (recap.workouts, recap.workout_hours, recap.longest_workout) == (2, 2, 1.5)


def test_main_sport_leaves_out_what_the_strap_detected() -> None:
    start = pd.date_range("2025-01-06 10:00", periods=8, freq="h", tz="UTC").to_series()
    kinds = [223, 223, 223, 223, 52, 1, 52, 14]
    workouts = pd.DataFrame({"start": start, "end": start + pd.Timedelta(minutes=9), "type": kinds})
    timeline = timeline_of(60.0, 10.0)
    recap = recap_of(replace(timeline, workouts=workouts))
    assert (recap.main_sport, recap.main_sport_workouts) == (52, 2)
    assert (recap.workouts, recap.started_workouts, recap.sports) == (8, 4, 3)

    detected = recap_of(replace(timeline, workouts=workouts.iloc[:4]))
    assert (detected.main_sport, detected.started_workouts) == (None, 0)


def test_missing_records_are_not_zero() -> None:
    timeline = timeline_of(60.0, 10.0)
    timeline.minutes.loc[timeline.minutes.index[:720], ["heart_rate", "steps"]] = np.nan
    assert recap_of(timeline).heart_beats == 43_200

    timeline.minutes[["heart_rate", "steps"]] = np.nan
    recap = recap_of(timeline)
    assert (recap.heart_beats, recap.steps) == (None, None)


def test_records_among_the_nights() -> None:
    timeline = timeline_of(60.0, 10.0)
    timeline.nights.loc[timeline.nights.index[3], "away"] = True  # local time is another one there
    timeline.nights.loc[timeline.nights.index[0], "end"] += pd.Timedelta(minutes=30)
    recap = recap_of(timeline)

    assert recap.longest_night == date(2025, 1, 6)
    assert recap.latest_night == date(2025, 1, 7)
    assert recap.earliest_morning == date(2025, 1, 8)
    assert recap.days == 5
    assert recap.slowest_night is None
    assert recap_of(timeline, lowest=44).slowest_night == date(2025, 1, 8)

    timeline.nights["away"] = True
    assert recap_of(timeline).latest_night is None
