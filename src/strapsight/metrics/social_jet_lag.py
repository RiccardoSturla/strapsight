"""Social jet lag: how much later sleep is on free days.

Sources: Wittmann et al. (2006), Chronobiology International, doi:10.1080/07420520500545979, for
the concept; Roenneberg et al. (2019), Biology, doi:10.3390/biology8030054, for the formula.
"""

from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd

from strapsight.metrics.bootstrap import block_weights, percentile_interval
from strapsight.result import NotCalculable
from strapsight.timeline import Timeline

MIN_FREE_NIGHTS = 8
MIN_WORK_NIGHTS = 20
SATURDAY, SUNDAY = 5, 6
HOUR = pd.Timedelta(hours=1)


@dataclass(frozen=True)
class FreeDays:
    """The days on which the user does not have to get up for work."""

    weekdays: frozenset[int] = frozenset({SATURDAY, SUNDAY})
    """0 is Monday."""
    holidays: tuple[tuple[date, date], ...] = ()
    """Periods off work, first and last day included."""

    def includes(self, days: pd.DatetimeIndex) -> pd.Series[bool]:
        """Return whether each day is free."""
        free = pd.Series(days.day_of_week.isin(self.weekdays), index=days)
        for first, last in self.holidays:
            free |= (days >= pd.Timestamp(first)) & (days <= pd.Timestamp(last))
        return free


@dataclass(frozen=True)
class SocialJetLag:
    """Mean midpoint of sleep on free days minus the one on workdays, in hours."""

    value: float
    """Positive when sleep is later on free days."""
    low: float
    high: float
    free_midpoint: float
    """Hours since local midnight, negative before it. A clock change at night does not count."""
    work_midpoint: float
    midpoints: pd.DataFrame
    """One row per night at home, by date of waking up: `midpoint` and `free`."""


def social_jet_lag(
    timeline: Timeline, free_days: FreeDays | None = None
) -> SocialJetLag | NotCalculable:
    """Compare the nights at home that end on free days with those that end on workdays."""
    free_days = free_days or FreeDays()
    nights = timeline.nights[~timeline.nights["away"]]
    dates = pd.DatetimeIndex(nights.index)
    free = free_days.includes(dates)
    if free.sum() < MIN_FREE_NIGHTS:
        return NotCalculable(f"{free.sum()} of {MIN_FREE_NIGHTS} nights before free days needed")
    if (~free).sum() < MIN_WORK_NIGHTS:
        return NotCalculable(f"{(~free).sum()} of {MIN_WORK_NIGHTS} nights before workdays needed")

    midpoint = middle_of_nights(nights)

    # Resample calendar days, so that missing nights and trips do not join distant weeks.
    calendar = pd.date_range(dates[0], dates[-1])
    hours = midpoint.reindex(calendar, fill_value=0.0).to_numpy()
    is_free = free.reindex(calendar, fill_value=False).to_numpy(dtype="float64")
    is_work = (~free).reindex(calendar, fill_value=False).to_numpy(dtype="float64")
    weights = block_weights(len(calendar))
    with np.errstate(invalid="ignore"):  # a resample can miss one of the two groups
        differences = weights @ (hours * is_free) / (weights @ is_free) - weights @ (
            hours * is_work
        ) / (weights @ is_work)
    low, high = percentile_interval(differences[np.isfinite(differences)])

    free_midpoint, work_midpoint = float(midpoint[free].mean()), float(midpoint[~free].mean())
    return SocialJetLag(
        value=free_midpoint - work_midpoint,
        low=low,
        high=high,
        free_midpoint=free_midpoint,
        work_midpoint=work_midpoint,
        midpoints=pd.DataFrame({"midpoint": midpoint, "free": free}),
    )


def middle_of_nights(nights: pd.DataFrame) -> pd.Series[float]:
    """Return the local time halfway through each night, in hours since midnight."""
    middle = nights["start"] + (nights["end"] - nights["start"]) / 2
    local = middle.dt.tz_localize(None) + pd.to_timedelta(nights["utc_offset"], unit="min")
    hours: pd.Series[float] = (local - pd.DatetimeIndex(nights.index).to_series()) / HOUR
    return hours
