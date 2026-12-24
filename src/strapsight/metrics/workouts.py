"""Each workout from the inside: heart rate next to the workouts of the same type.

There is no score and no training load. How far heart rate falls after the end is shown for each
workout, but not as a trend. In a laboratory it is measured from the peak of a maximal test
(Cole et al. 1999, doi:10.1056/nejm199910283411804). Here people stop when they like, often after
slowing down, and a wrist sensor sees the fall late (doi:10.1123/ijspp.2023-0120).
"""

from dataclasses import dataclass

import numpy as np
import pandas as pd

from strapsight.result import NotCalculable
from strapsight.timeline import MINUTE, Timeline

LEAD = 5
"""Minutes shown before the start."""
TRAIL = 10
"""Minutes shown after the end."""
FALL_MINUTES = 2
MIN_MINUTES = 10
"""Shorter workouts are listed, but not compared: often they were started by mistake."""
MIN_WORKOUTS = 10
"""Workouts of one type needed for a usual range."""
USUAL = (0.1, 0.9)
WEEK = pd.Timedelta(days=7)


@dataclass(frozen=True)
class UsualWorkout:
    """The range of the mean heart rate in 8 of 10 workouts of one type."""

    type: int
    low: float
    high: float
    minutes: float
    """Median length."""
    workouts: int


@dataclass(frozen=True)
class Habit:
    """How often there was a workout, in whole weeks from Monday to Sunday.

    A workout that was not recorded cannot be seen, so the real numbers can be higher.
    """

    weeks: int
    weeks_with: int
    """Weeks with at least one workout."""
    usual: float
    """Median number of workouts in a week."""
    longest_run: int
    """Most weeks in a row with at least one workout."""


@dataclass(frozen=True)
class WorkoutLog:
    """Every recorded workout, trips included."""

    workouts: pd.DataFrame
    """One row per workout, in order.

    - `start`: local time.
    - `type`: the number in the export.
    - `minutes`: length.
    - `heart_rate`, `peak`: mean and highest minute, missing if half has no heart rate.
    - `fall`: from the higher of the last two minutes to 2 minutes after the end.
    """
    curves: list[list[float]]
    """Heart rate in each minute, from 5 before the start to 10 after the end."""
    usual: list[UsualWorkout]
    """Types with enough workouts, the most frequent first."""
    types: pd.DataFrame
    """One row per type, the most frequent first: `type`, `workouts` and total `hours`."""
    habit: Habit | NotCalculable


def workout_log(timeline: Timeline) -> WorkoutLog | NotCalculable:
    """Cut the workouts out of the timeline."""
    workouts = timeline.workouts
    if workouts.empty:
        return NotCalculable("no workout in the recording")
    index = pd.DatetimeIndex(timeline.minutes.index)
    margin = LEAD + TRAIL
    # Missing values around the recording, so that every workout has its full margins
    rate = np.pad(
        timeline.minutes["heart_rate"].to_numpy(dtype="float64"), margin, constant_values=np.nan
    )
    first = index.searchsorted(workouts["start"].dt.floor("min")) + margin
    last = index.searchsorted(workouts["end"]) + margin
    stop = index.searchsorted(workouts["end"].dt.floor("min")) + margin

    rows, curves = [], []
    for begin, end, stopped in zip(first, last, stop, strict=True):
        during = pd.Series(rate[begin:end])
        known = during.count() * timeline.recording_interval >= len(during) / 2 and len(during) > 0
        rows.append(
            {
                "heart_rate": during.mean() if known else np.nan,
                "peak": during.max() if known else np.nan,
                "fall": pd.Series(rate[stopped - 2 : stopped]).max() - rate[stopped + FALL_MINUTES],
            }
        )
        curves.append(rate[begin - LEAD : end + TRAIL].tolist())
    offset = timeline.minutes["utc_offset"].ffill().bfill().to_numpy(dtype="float64")
    at_start = np.clip(first - margin, 0, len(index) - 1)
    table = pd.DataFrame(rows)
    table.insert(0, "minutes", (workouts["end"] - workouts["start"]).to_numpy() / MINUTE)
    table.insert(0, "type", workouts["type"].to_numpy())
    local = workouts["start"].dt.tz_localize(None).to_numpy()
    table.insert(0, "start", local + pd.to_timedelta(offset[at_start], unit="min").to_numpy())
    days = pd.DatetimeIndex(index[[0, -1]].tz_localize(None)) + pd.to_timedelta(
        offset[[0, -1]], unit="min"
    )
    types = table.groupby("type")["minutes"].agg(workouts="size", hours="sum").reset_index()
    types["hours"] /= 60
    types = types.sort_values(["workouts", "hours"], ascending=False, ignore_index=True)
    return WorkoutLog(table, curves, _usual(table), types, _habit(table["start"], days))


def _habit(starts: pd.Series[pd.Timestamp], recording: pd.DatetimeIndex) -> Habit | NotCalculable:
    """Count the workouts of each whole week between the ends of the recording."""
    monday = recording[0].ceil("D") + pd.Timedelta(days=-recording[0].ceil("D").weekday() % 7)
    weeks = (recording[1] + MINUTE - monday) // WEEK
    if weeks < 1:
        return NotCalculable("no whole week in the recording")
    position = (starts - monday) // WEEK
    counts = np.array([int((position == week).sum()) for week in range(weeks)])
    runs = "".join("x" if count else " " for count in counts).split()
    return Habit(
        weeks=int(weeks),
        weeks_with=int((counts > 0).sum()),
        usual=float(np.median(counts)),
        longest_run=max((len(run) for run in runs), default=0),
    )


def _usual(table: pd.DataFrame) -> list[UsualWorkout]:
    compared = table[(table["minutes"] >= MIN_MINUTES) & table["heart_rate"].notna()]
    found = []
    for kind, group in compared.groupby("type"):
        if len(group) >= MIN_WORKOUTS:
            low, high = group["heart_rate"].quantile(list(USUAL))
            length = float(group["minutes"].median())
            found.append(UsualWorkout(int(str(kind)), float(low), float(high), length, len(group)))
    return sorted(found, key=lambda usual: -usual.workouts)
