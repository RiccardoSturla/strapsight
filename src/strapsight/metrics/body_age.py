"""Body age: three habits turned into years, with published links to mortality.

An experimental indicator, not a validated measure. The conversion of a hazard ratio into years
follows Spiegelhalter (2016), BMC Medical Informatics and Decision Making,
doi:10.1186/s12911-016-0342-z. The links come from:

- Zhang et al. (2016), CMAJ, doi:10.1503/cmaj.150535, for resting heart rate;
- Paluch et al. (2022), Lancet Public Health, doi:10.1016/S2468-2667(21)00302-9, for steps;
- Windred et al. (2024), Sleep, doi:10.1093/sleep/zsad253, for sleep regularity.

The typical resting heart rate is the mean of adults in Ostchega et al. (2011), National Health
Statistics Reports 41, measured after sitting quietly for about 4 minutes.
"""

from dataclasses import dataclass

import numpy as np
import pandas as pd
from numpy.typing import NDArray

from strapsight.metrics.bootstrap import RESAMPLES, block_weights, percentile_interval
from strapsight.metrics.regularity import SleepRegularity
from strapsight.result import NotCalculable
from strapsight.timeline import Timeline

YEARS_PER_LOG_HAZARD = 10
"""The risk of dying grows by about 10% with each year of age, so a hazard ratio h is worth
10 x ln(h) years."""

TYPICAL_HEART_RATE = 72.0
HEART_RATE_RANGE = (45.0, 90.0)
"""The link is a straight line in this range. Values beyond it count as its ends."""
HEART_RATE_HAZARD = (1.09, 1.07, 1.12)
"""For 10 beats per minute more, with the 95% interval."""

STEPS = np.array([3553.0, 5801.0, 7842.0, 10901.0])
"""Median of each quarter of the people, from the least active."""
STEPS_HAZARD = np.array([(1, 1, 1), (0.60, 0.51, 0.71), (0.55, 0.49, 0.62), (0.47, 0.39, 0.57)])
TYPICAL_STEPS = (5801.0 + 7842.0) / 2

REGULARITY = np.array([65.10, 75.62, 80.99, 85.22, 89.80])
"""Median of each fifth of the people, from the least regular. The hazards are those adjusted
for physical activity among other things, so that steps are not counted twice."""
REGULARITY_HAZARD = np.array(
    [(1, 1, 1), (0.80, 0.69, 0.93), (0.75, 0.64, 0.88), (0.72, 0.61, 0.84), (0.70, 0.59, 0.83)]
)
TYPICAL_REGULARITY = 80.99

Array = NDArray[np.float64]

STILL_MINUTES = 5
WORKOUT_RECOVERY = 60
MIN_STILL_RECORDS = 30
"""Minutes awake and still that a day needs for a resting heart rate."""
MIN_KNOWN_SHARE = 0.8
MIN_DAYS = 14
TREND_DAYS = 28


@dataclass(frozen=True)
class Part:
    """One habit and what it adds or takes away."""

    value: float
    """In its own unit: beats per minute, steps per day, or points of the index."""
    typical: float
    years: float
    """Positive makes the body older."""
    low: float
    high: float


@dataclass(frozen=True)
class BodyAge:
    """Years added to the calendar age by three habits, compared with typical people."""

    difference: float
    low: float
    high: float
    """The interval covers other days of the same life and the uncertainty of the studies."""
    age: int | None
    """Calendar age as given by the user. The export has one, but in a file that stays closed."""
    heart_rate: Part
    steps: Part
    regularity: Part
    days: int
    """Days with both steps and a resting heart rate."""
    trend: pd.Series[float]
    """Difference in years over the 28 days that end on each date. Missing if too few."""


def body_age(
    timeline: Timeline, regularity: SleepRegularity | NotCalculable, age: int | None = None
) -> BodyAge | NotCalculable:
    """Add up the years of resting heart rate, steps and sleep regularity."""
    if isinstance(regularity, NotCalculable):
        return regularity
    daily = _daily_habits(timeline)
    for column, name in (("steps", "steps"), ("rate", "a resting heart rate")):
        if daily[column].count() < MIN_DAYS:
            found = daily[column].count()
            return NotCalculable(f"{found} of {MIN_DAYS} days with {name} needed")

    weights = block_weights(len(daily))
    rng = np.random.default_rng(1)
    spread = (regularity.high - regularity.low) / 3.92
    heart_rate = _part(
        daily["rate"].mean(),
        TYPICAL_HEART_RATE,
        _heart_rate_years(daily["rate"].mean(), _draw_line(HEART_RATE_HAZARD)),
        _heart_rate_years(
            _resampled_mean(daily["rate"], weights), _draw_line(HEART_RATE_HAZARD, rng)
        ),
    )
    steps = _part(
        daily["steps"].mean(),
        TYPICAL_STEPS,
        _curve_years(daily["steps"].mean(), STEPS, _draw_curve(STEPS_HAZARD), TYPICAL_STEPS),
        _curve_years(
            _resampled_mean(daily["steps"], weights),
            STEPS,
            _draw_curve(STEPS_HAZARD, rng),
            TYPICAL_STEPS,
        ),
    )
    regular = _part(
        regularity.value,
        TYPICAL_REGULARITY,
        _curve_years(
            regularity.value, REGULARITY, _draw_curve(REGULARITY_HAZARD), TYPICAL_REGULARITY
        ),
        _curve_years(
            rng.normal(regularity.value, spread, RESAMPLES),
            REGULARITY,
            _draw_curve(REGULARITY_HAZARD, rng),
            TYPICAL_REGULARITY,
        ),
    )
    parts = (heart_rate, steps, regular)
    low, high = percentile_interval(sum((years for _, years in parts), np.zeros(RESAMPLES)))
    return BodyAge(
        difference=sum(part.years for part, _ in parts),
        low=low,
        high=high,
        age=age,
        heart_rate=heart_rate[0],
        steps=steps[0],
        regularity=regular[0],
        days=int(daily.notna().all(axis=1).sum()),
        trend=_trend(daily, regularity.trend),
    )


def _daily_habits(timeline: Timeline) -> pd.DataFrame:
    """Return `steps` and the resting heart `rate` of each day at home, missing if incomplete.

    The rate is the median while awake after 5 minutes without a step: the studies measured
    people who had been sitting or lying still for a few minutes.
    """
    minutes, nights = timeline.minutes, timeline.nights
    index = pd.DatetimeIndex(minutes.index)
    offset = pd.to_timedelta(minutes["utc_offset"].ffill().bfill(), unit="min")
    day = (index.tz_localize(None) + pd.TimedeltaIndex(offset)).normalize()
    home = ~timeline.away_minutes().to_numpy()
    known = (minutes["state"] != "unknown").to_numpy() & home

    in_bed = np.zeros(len(index), dtype=bool)
    starts, ends = index.searchsorted(nights["start"]), index.searchsorted(nights["end"])
    for start, end in zip(starts, ends, strict=True):
        in_bed[start:end] = True
    moving = pd.Series((minutes["steps"] != 0) | (minutes["state"] != "awake") | in_bed)
    recently = moving.astype("float64").rolling(STILL_MINUTES + 1, min_periods=1).max() > 0
    workout = minutes["workout"].astype("float64")
    recovering = workout.rolling(WORKOUT_RECOVERY + 1, min_periods=1).max() > 0
    still = home & ~recently.to_numpy() & ~recovering.to_numpy()

    calendar = pd.date_range(day[0], day[-1])
    rate = minutes["heart_rate"].where(still).groupby(day)
    enough = rate.count() * timeline.recording_interval >= MIN_STILL_RECORDS
    steps = minutes["steps"].groupby(day).sum(min_count=1)
    complete = pd.Series(known).groupby(day).sum() >= MIN_KNOWN_SHARE * 24 * 60
    return pd.DataFrame(
        {"rate": rate.median().where(enough), "steps": steps.where(complete)}
    ).reindex(calendar)


def _heart_rate_years(rate: float | Array, log_hazard: float | Array) -> Array:
    """`log_hazard` is for one beat per minute."""
    beats = np.clip(rate, *HEART_RATE_RANGE) - TYPICAL_HEART_RATE
    return np.asarray(YEARS_PER_LOG_HAZARD * log_hazard * beats)


def _curve_years(value: float | Array, points: Array, log_hazards: Array, typical: float) -> Array:
    """Interpolate between groups of people. Beyond the outer groups nothing is assumed.

    There is one curve for all values, or one row of `log_hazards` for each.
    """
    if log_hazards.ndim == 1:
        logs = np.interp(value, points, log_hazards) - np.interp(typical, points, log_hazards)
        return np.asarray(YEARS_PER_LOG_HAZARD * logs, dtype="float64")
    pairs = zip(np.asarray(value), log_hazards, strict=True)
    return np.array([float(_curve_years(at, points, row, typical)) for at, row in pairs])


def _draw_line(
    hazard: tuple[float, float, float], rng: np.random.Generator | None = None
) -> float | Array:
    """Return the log hazard for one beat, or many values within its interval."""
    value, low, high = np.log(hazard) / 10
    return rng.normal(value, (high - low) / 3.92, RESAMPLES) if rng else float(value)


def _draw_curve(hazards: Array, rng: np.random.Generator | None = None) -> Array:
    """Return the log hazard of each group, or many curves within their intervals."""
    value, low, high = np.log(hazards).T
    if rng is None:
        return np.asarray(value)
    return rng.normal(value, (high - low) / 3.92, (RESAMPLES, len(value)))


def _resampled_mean(daily: pd.Series[float], weights: Array) -> Array:
    known = daily.notna().to_numpy()
    return np.asarray(weights @ daily.fillna(0).to_numpy() / (weights @ known))


def _part(value: float, typical: float, years: Array, drawn: Array) -> tuple[Part, Array]:
    low, high = percentile_interval(drawn)
    return Part(float(value), typical, float(years), low, high), drawn


def _trend(daily: pd.DataFrame, regularity: pd.Series[float]) -> pd.Series[float]:
    window = daily.rolling(TREND_DAYS, min_periods=MIN_DAYS).mean()
    index = regularity.reindex(daily.index)
    known = window.notna().all(axis=1) & index.notna()
    parts = [
        _heart_rate_years(_array(window["rate"][known]), _draw_line(HEART_RATE_HAZARD)),
        _curve_years(
            _array(window["steps"][known]), STEPS, _draw_curve(STEPS_HAZARD), TYPICAL_STEPS
        ),
        _curve_years(
            _array(index[known]), REGULARITY, _draw_curve(REGULARITY_HAZARD), TYPICAL_REGULARITY
        ),
    ]
    trend = pd.Series(np.nan, index=daily.index)
    trend[known] = np.sum(parts, axis=0)
    return trend


def _array(series: pd.Series[float]) -> Array:
    return np.asarray(series, dtype="float64")
