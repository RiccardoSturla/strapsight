"""Detection of the date shift in SLEEP_MINUTE."""

from dataclasses import dataclass

import pandas as pd

from strapsight.ingest.labels import (
    SLEEP_COLUMNS,
    find_episodes,
    parse_labels,
    parse_sleep_minutes,
)
from strapsight.result import NotCalculable

CANDIDATE_SHIFTS = range(-2, 3)
MIN_MATCHING_SHARE = 0.9
MIN_NIGHTS = 7


@dataclass(frozen=True)
class DateShift:
    """How many days late SLEEP_MINUTE is dated, with the evidence for it."""

    days: int
    matching_nights: int
    compared_nights: int
    steps_minutes_asleep: int | None
    """Minutes with steps during sleep after the correction. Few are expected.

    None if the export has no steps, so this check was not possible."""


def find_date_shift(tables: dict[str, pd.DataFrame]) -> DateShift | NotCalculable:
    """Compare SLEEP_MINUTE with SLEEP, whose dates are right, and with steps.

    A shift is accepted if the stage totals of nearly all nights match exactly, and if no other
    shift leaves fewer minutes with steps during sleep.
    """
    sleep = nights_with_sleep(tables["SLEEP"])
    if len(sleep) < MIN_NIGHTS:
        return NotCalculable(f"{len(sleep)} of {MIN_NIGHTS} nights needed to check sleep dates")

    minutes = parse_sleep_minutes(tables["SLEEP_MINUTE"])
    matches = {days: _count_matches(minutes, sleep, days) for days in CANDIDATE_SHIFTS}
    best = max(matches, key=lambda days: matches[days])
    if matches[best] < MIN_MATCHING_SHARE * len(sleep):
        return NotCalculable(
            f"the two sleep files agree on only {matches[best]} of {len(sleep)} nights"
        )

    if tables["ACTIVITY_MINUTE"].empty:
        return DateShift(best, matches[best], len(sleep), steps_minutes_asleep=None)

    asleep = minutes.loc[minutes["stage"] != "WAKE", "label"]
    step_labels = parse_labels(tables["ACTIVITY_MINUTE"])
    steps = {
        days: int((asleep - pd.Timedelta(days=days)).isin(step_labels).sum())
        for days in CANDIDATE_SHIFTS
    }
    if steps[best] > min(steps.values()):
        return NotCalculable("the dates of the sleep files disagree with the recorded steps")
    return DateShift(best, matches[best], len(sleep), steps[best])


def nights_with_sleep(sleep: pd.DataFrame) -> pd.DataFrame:
    """Drop the rows of SLEEP with zero durations: they mean missing data, not zero hours."""
    return sleep[sleep[["deepSleepTime", "shallowSleepTime", "REMTime"]].sum(axis=1) > 0]


def _count_matches(minutes: pd.DataFrame, sleep: pd.DataFrame, days: int) -> int:
    """Count the nights of SLEEP whose stage totals equal those of an episode on that date."""
    episodes = find_episodes(minutes)
    wake_dates = episodes["end"] - pd.Timedelta(minutes=1) - pd.Timedelta(days=days)
    episodes["date"] = wake_dates.dt.strftime("%Y-%m-%d")
    left = sleep.rename(columns={column: stage for stage, column in SLEEP_COLUMNS.items()})
    matched = left.merge(episodes, on=["date", *SLEEP_COLUMNS])
    return int(matched["date"].nunique())
