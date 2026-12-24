"""Sleep Regularity Index.

Source: Phillips et al. (2017), Scientific Reports, doi:10.1038/s41598-017-03171-4.
"""

from dataclasses import dataclass

import numpy as np
import pandas as pd
from numpy.typing import NDArray

from strapsight.metrics.bootstrap import block_weights, percentile_interval
from strapsight.result import NotCalculable
from strapsight.timeline import Timeline

DAY_MINUTES = 1440
MIN_KNOWN_SHARE = 0.8
MIN_DAY_PAIRS = 14
TREND_DAYS = 28


@dataclass(frozen=True)
class SleepRegularity:
    """How often the state, asleep or awake, is the same 24 hours later."""

    value: float
    """100 for identical days, 0 for a chance level of one half, -100 for opposite days."""
    low: float
    high: float
    day_pairs: int
    """Pairs of consecutive days with enough known minutes."""
    away_day_pairs: int
    """Pairs left out because of a trip."""
    trend: pd.Series[float]
    """Value over the last 28 day pairs, by the date on which they end. Missing if too few."""


def sleep_regularity(timeline: Timeline) -> SleepRegularity | NotCalculable:
    """Compute the index at home, with a 95% interval and a trend.

    The published formula averages over all pairs of minutes. Here the average is taken first
    for each minute of the day and then over the day, so that hours in which the strap is often
    charging weigh as much as the others. With complete data the two are equal.
    """
    same, away, dates = _compare_days(timeline)
    known = ~np.isnan(same)
    enough = known.mean(axis=1) >= MIN_KNOWN_SHARE
    if enough.sum() < MIN_DAY_PAIRS:
        return NotCalculable(f"{enough.sum()} of {MIN_DAY_PAIRS} pairs of complete days needed")
    if not known.any(axis=0).all():
        return NotCalculable("the strap was never worn at some time of the day")

    matches = np.where(known, same, 0.0)
    ones = np.ones((1, len(same)))
    weights = block_weights(len(same))
    low, high = percentile_interval(_index(weights @ matches, weights @ known))
    return SleepRegularity(
        value=float(_index(ones @ matches, ones @ known)[0]),
        low=low,
        high=high,
        day_pairs=int(enough.sum()),
        away_day_pairs=int(away.sum()),
        trend=_trend(matches, known, enough, dates),
    )


def _compare_days(
    timeline: Timeline,
) -> tuple[NDArray[np.float64], NDArray[np.bool_], pd.DatetimeIndex]:
    """Compare each minute with the one 24 hours later.

    Returns:
        A table with one row per pair of days and one column per minute, holding 1 for the same
        state, 0 for a different one and missing if either is unknown or away; whether each
        pair touches a trip; and the date of the second day.
    """
    minutes = timeline.minutes
    index = pd.DatetimeIndex(minutes.index)
    # Days are cut at midnight UTC. Any other cut gives the same pairs of minutes.
    full = pd.date_range(
        index[0].normalize(),
        index[-1].normalize() + pd.Timedelta(days=1),
        freq="min",
        inclusive="left",
    )
    state = minutes["state"].astype("str").reindex(full, fill_value="unknown")
    asleep = np.where(state == "unknown", np.nan, state == "asleep").reshape(-1, DAY_MINUTES)
    away_minutes = timeline.away_minutes().reindex(full, fill_value=False)
    away = away_minutes.to_numpy().reshape(-1, DAY_MINUTES)

    either_away = away[1:] | away[:-1]
    different = np.abs(asleep[1:] - asleep[:-1])
    same = np.where(either_away, np.nan, 1 - different)
    return same, either_away.any(axis=1), pd.DatetimeIndex(full[DAY_MINUTES::DAY_MINUTES])


def _index(matches: NDArray[np.float64], known: NDArray[np.float64]) -> NDArray[np.float64]:
    """Turn sums per minute of the day (columns) into one index per row, missing without data."""
    share = np.divide(matches, known, out=np.zeros(matches.shape), where=known > 0)
    found = (known > 0).sum(axis=1)
    mean = np.divide(share.sum(axis=1), found, out=np.full(len(share), np.nan), where=found > 0)
    return np.asarray(200 * (mean - 0.5))


def _trend(
    matches: NDArray[np.float64],
    known: NDArray[np.bool_],
    enough: NDArray[np.bool_],
    dates: pd.DatetimeIndex,
) -> pd.Series[float]:
    values = np.full(len(matches), np.nan)
    for end in range(TREND_DAYS, len(matches) + 1):
        window = slice(end - TREND_DAYS, end)
        per_minute = known[window].sum(axis=0, dtype="float64")
        if enough[window].sum() >= MIN_DAY_PAIRS and per_minute.all():
            values[end - 1] = _index(matches[window].sum(axis=0)[None], per_minute[None])[0]
    return pd.Series(values, index=dates.tz_localize(None))
