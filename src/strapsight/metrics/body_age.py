"""Body age: habits turned into years, with published links to mortality.

An experimental indicator, not a validated measure. The conversion of a hazard ratio into years
follows Spiegelhalter (2016), BMC Medical Informatics and Decision Making,
doi:10.1186/s12911-016-0342-z. The habits, and the idea of counting from what is recommended,
follow the Healthspan white paper of WHOOP (2025). The links come from:

- Zhang et al. (2016), CMAJ, doi:10.1503/cmaj.150535, for resting heart rate;
- Paluch et al. (2022), Lancet Public Health, doi:10.1016/S2468-2667(21)00302-9, for steps;
- Momma et al. (2022), British Journal of Sports Medicine, doi:10.1136/bjsports-2021-105061,
  for strength training;
- Saint-Maurice et al. (2024), Sleep, doi:10.1093/sleep/zsad312, for hours of sleep;
- Windred et al. (2024), Sleep, doi:10.1093/sleep/zsad253, for sleep regularity;
- Global BMI Mortality Collaboration (2016), Lancet, doi:10.1016/S0140-6736(16)30175-1, for
  weight.

The typical resting heart rate is the mean of adults in Ostchega et al. (2011), National Health
Statistics Reports 41, measured after sitting quietly for about 4 minutes.
"""

from collections.abc import Sequence
from dataclasses import dataclass, replace
from typing import Literal

import numpy as np
import pandas as pd
from numpy.typing import NDArray

from strapsight.metrics.bootstrap import RESAMPLES, block_weights, percentile_interval
from strapsight.metrics.regularity import SleepRegularity
from strapsight.metrics.sleep_debt import daily_sleep
from strapsight.result import NotCalculable
from strapsight.timeline import Timeline, during

Array = NDArray[np.float64]
Habit = Literal["heart_rate", "steps", "strength", "sleep", "regularity", "weight"]

YEARS_PER_LOG_HAZARD = 10
"""The risk of dying grows by about 10% with each year of age, so a hazard ratio h is worth
10 x ln(h) years."""


@dataclass(frozen=True)
class Curve:
    """The risk of dying for some values of a habit, from a study.

    Between two values the logarithm of the hazard is interpolated. Beyond the outer ones it
    stays the same, because the studies say nothing there.
    """

    points: Sequence[float]
    hazards: Sequence[tuple[float, float, float]]
    """Hazard ratio at each point, with its 95% interval."""
    reference: float
    """The value worth zero years: the recommended one, or a typical one if there is none."""

    def years(self, value: float | Array) -> Array:
        """Return the years added by a value, with the published hazards."""
        logs = np.log(self.hazards)[:, 0]
        return self._scaled(np.interp(value, self.points, logs), logs)

    def drawn_years(self, values: Array, rng: np.random.Generator) -> Array:
        """Return the years of each value, each with other hazards from their intervals."""
        middle, low, high = np.log(self.hazards).T
        draws = rng.normal(middle, (high - low) / 3.92, (len(values), len(middle)))
        pairs = zip(values, draws, strict=True)
        return np.array(
            [float(self._scaled(np.interp(x, self.points, logs), logs)) for x, logs in pairs]
        )

    def _scaled(self, log_hazard: float | Array, logs: Array) -> Array:
        at_reference = np.interp(self.reference, self.points, logs)
        return np.asarray(YEARS_PER_LOG_HAZARD * (log_hazard - at_reference), dtype="float64")


CURVES: dict[Habit, Curve] = {
    # 1.09 for 10 beats more, a straight line from 45 to 90. No rate is recommended
    "heart_rate": Curve((45, 90), ((1, 1, 1), (1.09**4.5, 1.07**4.5, 1.12**4.5)), 72),
    # Median of each quarter of the people. Below 60 years the risk levels off from 8,000
    "steps": Curve(
        (3553, 5801, 7842, 10901),
        ((1, 1, 1), (0.60, 0.51, 0.71), (0.55, 0.49, 0.62), (0.47, 0.39, 0.57)),
        8000,
    ),
    # Minutes a week. The lowest risk is at 40, and above it nothing more is taken away
    "strength": Curve((0, 40), ((1, 1, 1), (0.83, 0.79, 0.86)), 40),
    # Hours measured at the wrist. Above 7 nothing changes: a long sleep can follow an illness
    "sleep": Curve((5, 7), ((1.29, 1.09, 1.52), (1, 1, 1)), 7),
    # Median of each fifth of the people, adjusted for physical activity among other things
    "regularity": Curve(
        (65.10, 75.62, 80.99, 85.22, 89.80),
        ((1, 1, 1), (0.80, 0.69, 0.93), (0.75, 0.64, 0.88), (0.72, 0.61, 0.84), (0.70, 0.59, 0.83)),
        80.99,
    ),
    # Body mass index, at the middle of each group of people
    "weight": Curve(
        (16.75, 19.25, 21.25, 23.75, 26.25, 28.75, 32.5, 37.5, 50),
        (
            (1.51, 1.43, 1.59),
            (1.13, 1.09, 1.17),
            (1.00, 0.98, 1.02),
            (1.00, 0.99, 1.01),
            (1.07, 1.07, 1.08),
            (1.20, 1.18, 1.22),
            (1.45, 1.41, 1.48),
            (1.94, 1.87, 2.01),
            (2.76, 2.60, 2.92),
        ),
        23.75,
    ),
}
OLDER = 60
OLDER_STEPS = 6000
"""From 60 years the risk levels off between 6,000 and 8,000 steps."""

STRENGTH_TYPES = (16, 50, 52)
"""Bodyweight exercises, core training and strength training, as numbered in the export."""
ENDURANCE_TYPES = (1, 6, 8, 9, 10, 14, 23, 58, 125, 140, 141, 143, 155, 192, 203)
"""Running, walking, cycling, swimming, rowing and similar."""
ENDURANCE_STEPS = 100
"""The strap records few or no steps in many of these workouts. Each of their minutes counts at
least as one of moderate walking: Tudor-Locke et al. (2018), doi:10.1136/bjsports-2017-097628."""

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
    """Beats per minute, steps a day, minutes a week, hours, points or body mass index."""
    reference: float
    """The value worth zero years."""
    years: float
    """Positive makes the body older."""
    low: float
    high: float


@dataclass(frozen=True)
class BodyAge:
    """Years added to the calendar age by some habits."""

    difference: float
    low: float
    high: float
    """The interval covers other days of the same life and the uncertainty of the studies."""
    age: int | None
    """Calendar age as given by the user. The export has one, but in a file that stays closed."""
    parts: dict[Habit, Part]
    """Without `strength` if no workout was recorded, and without `weight` if it is not known."""
    days: int
    """Days with both steps and a resting heart rate."""
    trend: pd.Series[float]
    """Difference in years over the 28 days that end on each date. Missing if too few."""


def body_age(
    timeline: Timeline,
    regularity: SleepRegularity | NotCalculable,
    age: int | None = None,
    body_mass_index: float | None = None,
) -> BodyAge | NotCalculable:
    """Add up the years of each habit."""
    if isinstance(regularity, NotCalculable):
        return regularity
    daily = _daily_habits(timeline)
    needed = {"steps": "steps", "heart_rate": "a resting heart rate", "sleep": "a night"}
    for column, name in needed.items():
        if daily[column].count() < MIN_DAYS:
            found = daily[column].count()
            return NotCalculable(f"{found} of {MIN_DAYS} days with {name} needed")

    curves = dict(CURVES)
    if age is not None and age >= OLDER:
        curves["steps"] = replace(curves["steps"], reference=OLDER_STEPS)

    weights = block_weights(len(daily))
    rng = np.random.default_rng(1)
    spread = (regularity.high - regularity.low) / 3.92
    # The value of each habit, and the values it could have had on other days
    values: dict[Habit, tuple[float, Array]] = {
        habit: (float(daily[habit].mean()), _resampled_mean(daily[habit], weights))
        for habit in CURVES
        if habit in daily
    }
    values["regularity"] = (
        regularity.value,
        rng.normal(regularity.value, spread, RESAMPLES),
    )
    if body_mass_index is not None:
        values["weight"] = (body_mass_index, np.full(RESAMPLES, body_mass_index))

    parts: dict[Habit, Part] = {}
    total = np.zeros(RESAMPLES)
    for habit, curve in curves.items():
        if habit not in values:
            continue
        value, resampled = values[habit]
        drawn = curve.drawn_years(resampled, rng)
        total += drawn
        parts[habit] = Part(
            value, curve.reference, float(curve.years(value)), *percentile_interval(drawn)
        )
    low, high = percentile_interval(total)
    recent = daily.rolling(TREND_DAYS, min_periods=MIN_DAYS).mean()
    recent["regularity"] = regularity.trend.reindex(daily.index)
    return BodyAge(
        difference=sum(part.years for part in parts.values()),
        low=low,
        high=high,
        age=age,
        parts=parts,
        days=int(daily[["steps", "heart_rate"]].notna().all(axis=1).sum()),
        trend=_trend(recent, curves, parts["weight"].years if "weight" in parts else 0.0),
    )


def _daily_habits(timeline: Timeline) -> pd.DataFrame:
    """Return the habits of each day at home, missing if incomplete.

    The rate is the median while awake after 5 minutes without a step: the studies measured
    people who had been sitting or lying still for a few minutes. `strength` is in minutes a
    week, and only there if the person records workouts.
    """
    minutes, nights = timeline.minutes, timeline.nights
    index = pd.DatetimeIndex(minutes.index)
    offset = pd.to_timedelta(minutes["utc_offset"].ffill().bfill(), unit="min")
    day = (index.tz_localize(None) + pd.TimedeltaIndex(offset)).normalize()
    home = ~timeline.away_minutes().to_numpy()
    known = (minutes["state"] != "unknown").to_numpy() & home

    in_bed = during(nights, index)
    moving = pd.Series((minutes["steps"] != 0) | (minutes["state"] != "awake") | in_bed)
    recently = moving.astype("float64").rolling(STILL_MINUTES + 1, min_periods=1).max() > 0
    workout = minutes["workout"].astype("float64")
    recovering = workout.rolling(WORKOUT_RECOVERY + 1, min_periods=1).max() > 0
    still = home & ~recently.to_numpy() & ~recovering.to_numpy()

    calendar = pd.date_range(day[0], day[-1])
    rate = minutes["heart_rate"].where(still).groupby(day)
    enough = rate.count() * timeline.recording_interval >= MIN_STILL_RECORDS
    complete = pd.Series(known).groupby(day).sum() >= MIN_KNOWN_SHARE * 24 * 60
    kinds = timeline.workouts["type"]
    endurance = during(timeline.workouts[kinds.isin(ENDURANCE_TYPES)], index)
    steps = minutes["steps"].mask(endurance, minutes["steps"].clip(lower=ENDURANCE_STEPS))
    daily = pd.DataFrame(
        {
            "heart_rate": rate.median().where(enough),
            "steps": steps.groupby(day).sum(min_count=1).where(complete),
        }
    ).reindex(calendar)
    away = nights.index[nights["away"].astype(bool)]
    daily["sleep"] = daily_sleep(timeline)["night"].drop(away, errors="ignore").reindex(calendar)
    if not timeline.workouts.empty:
        strength = during(timeline.workouts[kinds.isin(STRENGTH_TYPES)], index)
        daily["strength"] = 7.0 * pd.Series(strength).groupby(day).sum().where(complete)
    return daily


def _resampled_mean(daily: pd.Series[float], weights: Array) -> Array:
    known = daily.notna().to_numpy()
    return np.asarray(weights @ daily.fillna(0).to_numpy() / (weights @ known))


def _trend(recent: pd.DataFrame, curves: dict[Habit, Curve], constant: float) -> pd.Series[float]:
    years = [
        pd.Series(curve.years(recent[habit].to_numpy(dtype="float64")), index=recent.index)
        for habit, curve in curves.items()
        if habit in recent
    ]
    return pd.concat(years, axis=1).sum(axis=1, skipna=False) + constant
