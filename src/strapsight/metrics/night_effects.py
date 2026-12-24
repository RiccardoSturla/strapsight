"""What moved the nights: how heart rate asleep differs after some days.

A plain comparison between the nights of one person, not an experiment. Three kinds of night are
compared at the same time with least squares, because a day can have a workout, many steps and a
late evening together.
"""

from dataclasses import dataclass
from typing import Literal

import numpy as np
import pandas as pd
from numpy.typing import NDArray

from strapsight.metrics.bootstrap import block_weights, percentile_interval
from strapsight.result import NotCalculable
from strapsight.timeline import Timeline

TREND_DAYS = 29
"""Each night is compared with the month around it, so that seasons do not count as effects."""
MIN_TREND_NIGHTS = 14
LATE_HOURS = 1.0
"""Later than the median start of the month around."""
MANY_STEPS = 0.75
"""A day has many steps if it is among the top quarter."""
MIN_KNOWN_SHARE = 0.8
MIN_NIGHTS = 10
"""Nights needed with and without each kind of day."""

Cause = Literal["workout", "late", "steps"]


@dataclass(frozen=True)
class Effect:
    """Beats per minute that the nights after one kind of day have more than the others."""

    cause: Cause
    value: float
    low: float
    high: float
    nights: int
    """Nights after such a day."""


@dataclass(frozen=True)
class NightEffects:
    """The effects that could be estimated, on the same nights."""

    effects: list[Effect]
    nights: int
    many_steps: float | None
    """Steps from which a day belongs to the top quarter."""


def night_effects(timeline: Timeline, heart_rate: pd.Series[float]) -> NightEffects | NotCalculable:
    """Compare the nights at home.

    Args:
        timeline: The cleaned data.
        heart_rate: Mean heart rate asleep of each night, by date of waking up.
    """
    nights = timeline.nights[~timeline.nights["away"]]
    calendar = pd.date_range(timeline.nights.index[0], timeline.nights.index[-1])
    rate = heart_rate.where(~timeline.nights["away"]).reindex(calendar)
    offset = pd.to_timedelta(nights["utc_offset"], unit="min")
    start = nights["start"].dt.tz_localize(None) + offset
    hour = (start - pd.DatetimeIndex(nights.index).to_series()) / pd.Timedelta(hours=1)
    hour = hour.reindex(calendar)
    days = _days(timeline).shift(1, freq="D").reindex(calendar)

    threshold = days["steps"].quantile(MANY_STEPS) if days["steps"].notna().any() else None
    causes: dict[Cause, pd.Series[float]] = {
        "workout": (days["workout"] > 0).astype("float64").where(days["workout"].notna()),
        "late": (hour - _around(hour) >= LATE_HOURS).astype("float64").where(hour.notna()),
        "steps": (days["steps"] >= (threshold or 0)).astype("float64").where(days["steps"].notna()),
    }
    outcome = rate - _around(rate)
    used = [cause for cause, days_of in causes.items() if _enough(days_of[outcome.notna()])]
    if not used:
        return NotCalculable(f"fewer than {MIN_NIGHTS} nights after each kind of day")

    table = pd.DataFrame({cause: causes[cause] for cause in used})
    complete = (table.notna().all(axis=1) & outcome.notna()).to_numpy()
    table = table[complete]
    if not all(_enough(table[cause]) for cause in used):
        return NotCalculable("too few nights with all the data")
    model = np.column_stack([np.ones(len(table)), table.to_numpy(dtype="float64")])
    values = np.asarray(outcome[complete], dtype="float64")
    # Resample calendar days, so that missing nights and trips do not join distant weeks
    weights = block_weights(len(calendar))[:, complete]
    estimate = _fit(model, values, np.ones((1, len(values))))[0]
    resampled = _fit(model, values, weights)
    effects = [
        Effect(
            cause,
            float(estimate[column]),
            *percentile_interval(resampled[:, column]),
            nights=int(table[cause].sum()),
        )
        for column, cause in enumerate(used, start=1)
    ]
    return NightEffects(effects, len(table), None if threshold is None else float(threshold))


def _days(timeline: Timeline) -> pd.DataFrame:
    """Return the minutes of workout and the `steps` of each local day, missing if incomplete."""
    minutes = timeline.minutes
    index = pd.DatetimeIndex(minutes.index)
    offset = pd.to_timedelta(minutes["utc_offset"].ffill().bfill(), unit="min")
    day = (index.tz_localize(None) + pd.TimedeltaIndex(offset)).normalize()
    known = (minutes["state"] != "unknown").groupby(day).sum() >= MIN_KNOWN_SHARE * 24 * 60
    return pd.DataFrame(
        {
            "workout": minutes["workout"].astype("float64").groupby(day).sum(),
            "steps": minutes["steps"].groupby(day).sum(min_count=1).where(known),
        }
    ).reindex(pd.date_range(day[0], day[-1]))


def _around(series: pd.Series[float]) -> pd.Series[float]:
    """Return the median of the month around each day."""
    return series.rolling(TREND_DAYS, center=True, min_periods=MIN_TREND_NIGHTS).median()


def _enough(after: pd.Series[float]) -> bool:
    return bool(after.sum() >= MIN_NIGHTS and (after == 0).sum() >= MIN_NIGHTS)


def _fit(
    model: NDArray[np.float64], values: NDArray[np.float64], weights: NDArray[np.float64]
) -> NDArray[np.float64]:
    """Return the least squares coefficients for each row of weights."""
    squares = np.einsum("rn,ni,nj->rij", weights, model, model, optimize=True)
    products = np.einsum("rn,ni,n->ri", weights, model, values, optimize=True)
    # A resample can lack one kind of day: the pseudo-inverse gives it no effect
    return np.asarray(np.einsum("rij,rj->ri", np.linalg.pinv(squares), products))
