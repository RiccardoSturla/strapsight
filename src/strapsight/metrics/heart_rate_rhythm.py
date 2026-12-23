"""Daily heart rate rhythm: level, size and timing of the daily cycle.

Source: Cornelissen (2014), Theoretical Biology and Medical Modelling, doi:10.1186/1742-4682-11-16.
The population-mean cosinor is adapted by using the days of one person in place of people.
"""

from dataclasses import dataclass

import numpy as np
import pandas as pd
from numpy.typing import NDArray

from strapsight.metrics.bootstrap import block_weights, percentile_interval
from strapsight.result import NotCalculable
from strapsight.timeline import Timeline

BIN_MINUTES = 15
WORKOUT_RECOVERY = "60min"
MIN_KNOWN_SHARE = 0.8
MAX_GAP_MINUTES = 180
MIN_DAYS = 14


@dataclass(frozen=True)
class Estimate:
    """A value with its 95% interval."""

    value: float
    low: float
    high: float


@dataclass(frozen=True)
class HeartRateRhythm:
    """A cosine with a period of 24 hours fitted to heart rate."""

    mean: Estimate
    """Level around which the curve moves, in beats per minute."""
    amplitude: Estimate
    """Distance from that level to the peak, in beats per minute."""
    peak_hour: Estimate
    """Local time of the peak, in hours. Its interval can cross midnight, for example 23 to 1."""
    explained: float
    """Share of the variation of the average day that the curve explains, from 0 to 1.

    When it is low, the heart rate does not follow one wave and its real peaks are elsewhere.
    """
    days: int
    """Days at home with enough heart rate."""
    curve: pd.DataFrame
    """The average day by local hour: `observed` and `fitted`."""


def heart_rate_rhythm(
    timeline: Timeline, include_workouts: bool = False
) -> HeartRateRhythm | NotCalculable:
    """Fit the curve to each day at home and average its coefficients.

    Workouts and the hour after them are left out unless asked for: their time of day would
    otherwise move the curve.
    """
    # With sparse records, shorter bins would be empty by design
    bin_minutes = max(BIN_MINUTES, 30 if timeline.recording_interval > BIN_MINUTES else 0)
    days, hours = _bin_by_day(timeline, bin_minutes, include_workouts)
    enough = _has_enough(days.notna().to_numpy(), bin_minutes)
    if enough.sum() < MIN_DAYS:
        return NotCalculable(f"{enough.sum()} of {MIN_DAYS} days with enough heart rate needed")

    angle = 2 * np.pi * hours / 24
    model = np.column_stack([np.ones(len(hours)), np.cos(angle), np.sin(angle)])
    coefficients = np.zeros((len(days), 3))
    for number in np.flatnonzero(enough):
        rate = days.iloc[number].to_numpy()
        known = ~np.isnan(rate)
        coefficients[number] = np.linalg.lstsq(model[known], rate[known])[0]

    # Resample calendar days, so that missing days and trips do not join distant weeks
    weights = block_weights(len(days))
    counts = weights @ enough
    resampled = (weights @ coefficients)[counts > 0] / counts[counts > 0, None]
    average = coefficients[enough].mean(axis=0)
    observed, fitted = days[enough].mean().to_numpy(), model @ average
    return HeartRateRhythm(
        mean=Estimate(float(average[0]), *percentile_interval(resampled[:, 0])),
        amplitude=Estimate(
            float(np.hypot(average[1], average[2])),
            *percentile_interval(np.hypot(resampled[:, 1], resampled[:, 2])),
        ),
        peak_hour=_peak(average, resampled),
        explained=float(1 - np.nanvar(observed - fitted) / np.nanvar(observed)),
        days=int(enough.sum()),
        curve=pd.DataFrame(
            {"observed": observed, "fitted": fitted},
            index=pd.Index(hours, name="hour"),
        ),
    )


def _bin_by_day(
    timeline: Timeline, bin_minutes: int, include_workouts: bool
) -> tuple[pd.DataFrame, NDArray[np.float64]]:
    """Average heart rate at home in bins of local time.

    Returns:
        One row per calendar day and one column per bin, and the mean hour of the records in
        each bin. With sparse records this is not the centre of the bin.
    """
    minutes = timeline.minutes
    used = minutes["heart_rate"].notna() & minutes["utc_offset"].notna() & ~timeline.away_minutes()
    if not include_workouts:
        recovery = pd.Timedelta(WORKOUT_RECOVERY) + pd.Timedelta(minutes=1)
        used &= minutes["workout"].astype("float64").rolling(recovery).max() == 0

    offset = pd.to_timedelta(minutes.loc[used, "utc_offset"], unit="min")
    local = pd.DatetimeIndex(offset.index).tz_localize(None) + pd.TimedeltaIndex(offset)
    records = pd.DataFrame(
        {
            "rate": minutes.loc[used, "heart_rate"].to_numpy(dtype="float64"),
            "day": local.normalize(),
            "minute": local.hour * 60 + local.minute,
        }
    )
    records["bin"] = records["minute"] // bin_minutes
    bins = range(24 * 60 // bin_minutes)
    centre = pd.Series([(number + 0.5) * bin_minutes for number in bins])
    hours = records.groupby("bin")["minute"].mean().reindex(bins).fillna(centre) / 60
    table = records.groupby(["day", "bin"])["rate"].mean().unstack().reindex(columns=bins)
    if not table.empty:
        table = table.reindex(pd.date_range(table.index[0], table.index[-1]))
    return table, hours.to_numpy()


def _has_enough(known: NDArray[np.bool_], bin_minutes: int) -> NDArray[np.bool_]:
    """Return which days have enough bins and no long gap."""
    gap = np.zeros(len(known))
    longest = np.zeros(len(known))
    for column in known.T:
        gap = np.where(column, 0, gap + bin_minutes)
        longest = np.maximum(longest, gap)
    return np.asarray((known.mean(axis=1) >= MIN_KNOWN_SHARE) & (longest <= MAX_GAP_MINUTES))


def _peak(average: NDArray[np.float64], resampled: NDArray[np.float64]) -> Estimate:
    """Return the time of the peak. Differences are taken around the clock, across midnight."""
    peak = np.arctan2(average[2], average[1]) * 12 / np.pi
    peaks = np.arctan2(resampled[:, 2], resampled[:, 1]) * 12 / np.pi
    low, high = percentile_interval((peaks - peak + 12) % 24 - 12)
    return Estimate(float(peak % 24), float((peak + low) % 24), float((peak + high) % 24))
