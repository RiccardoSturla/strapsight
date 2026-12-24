from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import pytest

from strapsight.ingest.dates import DateShift
from strapsight.metrics.night_effects import Effect, NightEffects, night_effects
from strapsight.metrics.sleeping_heart_rate import night_details
from strapsight.result import NotCalculable
from strapsight.synthetic import Person, make_export
from strapsight.timeline import Timeline, build_timeline
from tests.conftest import read

DAYS = 200


def timeline_of(rng: np.random.Generator) -> tuple[Timeline, pd.DataFrame]:
    """Days in steps of an hour, with random workouts, late nights and steps."""
    index = pd.date_range("2025-01-06", periods=DAYS * 1440, freq="min", tz="UTC")
    dates = index[::1440].tz_localize(None)
    truth = pd.DataFrame(
        {"workout": rng.random(DAYS) < 0.3, "steps": rng.random(DAYS), "late": 0}, index=dates
    )
    truth["late"] = rng.random(DAYS) < 0.2
    hour = np.asarray(index.hour)
    minutes = pd.DataFrame(
        {
            "state": "awake",
            "steps": np.where(hour == 12, np.repeat(truth["steps"], 1440) * 200, 0.0),
            "workout": (hour == 18) & np.repeat(truth["workout"].to_numpy(), 1440),
            "utc_offset": 0.0,
        },
        index=index,
    )
    start = dates[1:].tz_localize("UTC") + pd.to_timedelta(truth["late"].iloc[1:] * 90, unit="min")
    nights = pd.DataFrame(
        {"start": start, "end": start + pd.Timedelta(hours=7), "utc_offset": 0, "away": False}
    ).set_axis(dates[1:])
    return Timeline(minutes, nights, DateShift(0, 0, 0, None), 0, 1, 0), truth


def rates_of(truth: pd.DataFrame, noise: np.ndarray) -> pd.Series[float]:
    """Two beats after a workout, one after a late start, none after many steps, and a trend."""
    before = truth["workout"].shift(1).iloc[1:].astype("float64")
    slow = 5 * np.sin(np.arange(len(before)) / 60)
    return 50 + 2 * before + truth["late"].iloc[1:].astype("float64") + slow + noise


def test_known_effects_are_recovered_with_their_intervals() -> None:
    rng = np.random.default_rng(0)
    found: list[dict[str, Effect]] = []
    for _ in range(30):
        timeline, truth = timeline_of(rng)
        result = night_effects(timeline, rates_of(truth, rng.normal(0, 1, DAYS - 1)))
        assert isinstance(result, NightEffects)
        found.append({effect.cause: effect for effect in result.effects})

    for cause, true in (("workout", 2.0), ("late", 1.0), ("steps", 0.0)):
        effects = [effects[cause] for effects in found]
        assert np.mean([effect.value for effect in effects]) == pytest.approx(true, abs=0.12)
        assert np.mean([effect.low <= true <= effect.high for effect in effects]) >= 0.8


def test_trips_and_nights_without_heart_rate_are_left_out() -> None:
    rng = np.random.default_rng(1)
    timeline, truth = timeline_of(rng)
    rates = rates_of(truth, np.zeros(DAYS - 1))
    rates.iloc[50:60] = 90
    timeline.nights.loc[timeline.nights.index[50:60], "away"] = True
    rates.iloc[100] = np.nan
    result = night_effects(timeline, rates)

    assert isinstance(result, NightEffects)
    assert result.nights == DAYS - 1 - 11
    assert result.effects[0].value == pytest.approx(2, abs=0.2)


def test_kinds_of_day_that_are_too_rare_are_not_estimated() -> None:
    timeline, truth = timeline_of(np.random.default_rng(2))
    timeline.minutes["workout"] = False
    timeline.minutes["steps"] = np.nan
    rates = rates_of(truth, np.zeros(DAYS - 1))
    result = night_effects(timeline, rates)
    assert isinstance(result, NightEffects)
    assert [effect.cause for effect in result.effects] == ["late"]
    assert result.many_steps is None

    assert isinstance(night_effects(timeline, rates * np.nan), NotCalculable)


def test_effects_of_a_generated_person_are_found() -> None:
    person = Person(days=150, trip=None, workout_effect=4, late_effect=0, heart_rate_amplitude=0)
    timeline = build_timeline(read(make_export(person)), ZoneInfo(person.home_zone))
    assert isinstance(timeline, Timeline)
    result = night_effects(timeline, night_details(timeline).summary["heart_rate"])

    assert isinstance(result, NightEffects)
    workout = result.effects[0]
    assert workout.cause == "workout"
    assert workout.low < 4 < workout.high
    assert workout.low > 3
