"""Sleep debt: how far recent sleep is from a target chosen by the user.

A simple indicator, not a validated measure: no original paper defines this exact sum. The
14-day window matches the experiment in Van Dongen et al. (2003), Sleep, doi:10.1093/sleep/26.2.117.
"""

from dataclasses import dataclass

import pandas as pd

from strapsight.result import NotCalculable
from strapsight.timeline import Timeline

DEFAULT_TARGET_HOURS = 8.0
COMPARED_TARGETS = (7.0, 8.0, 9.0)
WINDOW_DAYS = 14
MIN_VALID_DAYS = 11


@dataclass(frozen=True)
class SleepDebt:
    """Hours of sleep missing over the last 14 days, compared with a target."""

    value: float
    """Negative for a surplus."""
    target: float
    """Hours of sleep per day."""
    by_target: dict[float, float]
    """The same sum for other targets, because the choice matters more than anything else."""
    mean_sleep: float
    """Hours per valid day in the window."""
    nap_hours: float
    """Total in the window. Shown apart because the strap can record naps that never happened."""
    valid_days: int
    daily_sleep: pd.Series[float]
    """Hours asleep on each day, naps included. Missing without a recorded night."""
    trend: pd.Series[float]
    """Sleep debt over the 14 days that end on each date. Missing if too few are valid."""


def sleep_debt(
    timeline: Timeline, target: float = DEFAULT_TARGET_HOURS
) -> SleepDebt | NotCalculable:
    """Sum the difference between the target and the sleep of the last 14 days.

    Longer nights offset shorter ones. Days without a recorded night are missing, not zero.
    """
    parts = _daily_sleep(timeline)
    daily = parts.sum(axis=1, skipna=False)
    recent = daily.iloc[-WINDOW_DAYS:].dropna()
    if len(recent) < MIN_VALID_DAYS:
        return NotCalculable(f"{len(recent)} of {MIN_VALID_DAYS} days with a night needed")

    window = daily.rolling(WINDOW_DAYS, min_periods=MIN_VALID_DAYS)
    return SleepDebt(
        value=_debt(recent, target),
        target=target,
        by_target={other: _debt(recent, other) for other in COMPARED_TARGETS},
        mean_sleep=float(recent.mean()),
        nap_hours=float(parts["naps"].iloc[-WINDOW_DAYS:].sum()),
        valid_days=len(recent),
        daily_sleep=daily,
        trend=target * window.count() - window.sum(),
    )


def _debt(sleep: pd.Series[float], target: float) -> float:
    return float((target - sleep).sum())


def _daily_sleep(timeline: Timeline) -> pd.DataFrame:
    """Return the hours asleep, at `night` and in `naps`, for every local date recorded.

    A night counts for the date of waking up, a nap for the date on which it happens. Dates
    without a recorded night are missing.
    """
    minutes, nights = timeline.minutes, timeline.nights
    index = pd.DatetimeIndex(minutes.index)
    # Between two time zones the offset is missing: the previous one is close enough for a date.
    offset = pd.to_timedelta(minutes["utc_offset"].ffill().bfill(), unit="min")
    day = (index.tz_localize(None) + pd.TimedeltaIndex(offset)).normalize().to_series(index=index)
    calendar = pd.date_range(day.iloc[0], day.iloc[-1])

    is_night = pd.Series(False, index=index)
    starts, ends = index.searchsorted(nights["start"]), index.searchsorted(nights["end"])
    for wake_date, start, end in zip(nights.index, starts, ends, strict=True):
        day.iloc[start:end] = wake_date
        is_night.iloc[start:end] = True

    asleep = minutes["state"] == "asleep"
    parts = pd.DataFrame({"night": asleep & is_night, "naps": asleep & ~is_night})
    hours = parts.groupby(day.to_numpy()).sum() / 60
    return hours[hours.index.isin(nights.index)].reindex(calendar)
