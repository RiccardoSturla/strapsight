"""Chronotype: early or late, compared with other people.

Source: Fischer et al. (2017), PLoS ONE, doi:10.1371/journal.pone.0178782. It measured the
chronotype as the middle of sleep on weekends in 53,689 people in the United States. All limits
between the groups are values reported there. The names of birds are ours.
"""

from dataclasses import dataclass
from typing import Literal

import pandas as pd

from strapsight.metrics.bootstrap import block_weights, percentile_interval
from strapsight.metrics.social_jet_lag import MIN_FREE_NIGHTS, FreeDays, middle_of_nights
from strapsight.result import NotCalculable
from strapsight.timeline import Timeline

FIRST_QUARTER = 2 + 24 / 60
"""A quarter of the people are earlier than this, in hours since midnight."""
AVERAGE = 3.43
LAST_QUARTER = 4.25
"""A quarter of the people are later than this."""
VERY_LATE = 6.0
"""The study calls anything beyond this very late."""

Bird = Literal["skylark", "robin", "nightingale", "nightjar", "owl"]


@dataclass(frozen=True)
class Chronotype:
    """The usual middle of sleep on free days, in hours since local midnight."""

    value: float
    low: float
    high: float
    bird: Bird
    """The group of this value, from the earliest to the latest."""
    nights: int


def chronotype(timeline: Timeline, free_days: FreeDays | None = None) -> Chronotype | NotCalculable:
    """Average the middle of the nights at home before free days.

    Workdays are left out because alarm clocks, more than preference, decide when they start.
    """
    nights = timeline.nights[~timeline.nights["away"]]
    dates = pd.DatetimeIndex(nights.index)
    free = (free_days or FreeDays()).includes(dates)
    if free.sum() < MIN_FREE_NIGHTS:
        return NotCalculable(f"{free.sum()} of {MIN_FREE_NIGHTS} nights before free days needed")

    midpoint = middle_of_nights(nights)[free]
    calendar = pd.date_range(dates[0], dates[-1])
    hours = midpoint.reindex(calendar, fill_value=0.0).to_numpy()
    is_free = free.reindex(calendar, fill_value=False).to_numpy(dtype="float64")
    weights = block_weights(len(calendar))
    counts = weights @ is_free
    low, high = percentile_interval((weights @ hours)[counts > 0] / counts[counts > 0])

    value = float(midpoint.mean())
    return Chronotype(value, low, high, _bird(value), int(free.sum()))


def _bird(midpoint: float) -> Bird:
    if midpoint < FIRST_QUARTER:
        return "skylark"
    if midpoint < AVERAGE:
        return "robin"
    if midpoint <= LAST_QUARTER:
        return "nightingale"
    return "nightjar" if midpoint <= VERY_LATE else "owl"
