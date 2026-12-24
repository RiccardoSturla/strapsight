from dataclasses import replace
from datetime import date

import numpy as np
import pandas as pd

from strapsight.recap import make_recap
from strapsight.timeline import Timeline
from tests.test_social_jet_lag import nights_of


def timeline_of(rate: float, steps: float, interval: int = 1) -> Timeline:
    """Five nights around different midpoints, and one day of records."""
    index = pd.date_range("2025-01-06", periods=1440 // interval, freq=f"{interval}min", tz="UTC")
    minutes = pd.DataFrame({"heart_rate": rate, "steps": steps}, index=index)
    timeline = nights_of([3.0, 5.0, 2.0, 9.0, 3.0])
    return replace(timeline, minutes=minutes, recording_interval=interval)


def test_beats_and_steps_are_counted() -> None:
    recap = make_recap(timeline_of(60.0, 10.0))
    assert (recap.heart_beats, recap.recorded_hours, recap.steps) == (86_400, 24, 14_400)

    sparse = make_recap(timeline_of(60.0, 0.0, interval=5))
    assert (sparse.heart_beats, sparse.recorded_hours) == (86_400, 24)


def test_missing_records_are_not_zero() -> None:
    timeline = timeline_of(60.0, 10.0)
    timeline.minutes.loc[timeline.minutes.index[:720], ["heart_rate", "steps"]] = np.nan
    assert make_recap(timeline).heart_beats == 43_200

    timeline.minutes[["heart_rate", "steps"]] = np.nan
    recap = make_recap(timeline)
    assert (recap.heart_beats, recap.steps) == (None, None)


def test_records_among_the_nights() -> None:
    timeline = timeline_of(60.0, 10.0)
    timeline.nights.loc[timeline.nights.index[3], "away"] = True  # local time is another one there
    timeline.nights.loc[timeline.nights.index[0], "end"] += pd.Timedelta(minutes=30)
    recap = make_recap(timeline)

    assert recap.longest_night == date(2025, 1, 6)
    assert recap.latest_night == date(2025, 1, 7)
    assert recap.earliest_morning == date(2025, 1, 8)
    assert recap.days == 5

    timeline.nights["away"] = True
    assert make_recap(timeline).latest_night is None
