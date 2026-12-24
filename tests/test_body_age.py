from dataclasses import replace

import numpy as np
import pandas as pd
import pytest

from strapsight.ingest.dates import DateShift
from strapsight.metrics.body_age import CURVES, BodyAge, Habit, body_age
from strapsight.metrics.regularity import SleepRegularity
from strapsight.result import NotCalculable
from strapsight.timeline import Timeline


def timeline_of(rate: float = 72, steps: float = 8000, days: int = 40) -> Timeline:
    """Sleep until 7:00, walk from 12:00 to 13:00 with a fast heart, and sit still otherwise."""
    index = pd.date_range("2025-01-06", periods=days * 1440, freq="min", tz="UTC")
    asleep, walking = index.hour < 7, index.hour == 12
    minutes = pd.DataFrame(
        {
            "state": np.where(asleep, "asleep", "awake"),
            "heart_rate": np.select([asleep, walking], [50.0, 120.0], rate),
            "steps": np.where(walking, steps / 60, 0.0),
            "utc_offset": 0.0,
            "workout": False,
        },
        index=index,
    )
    starts = index[::1440]
    nights = pd.DataFrame(
        {"start": starts, "end": starts + pd.Timedelta(hours=7), "away": False},
        index=starts.tz_localize(None),
    )
    return Timeline(minutes, nights, DateShift(0, 0, 0, None), 0, 1, 0)


def with_workouts(timeline: Timeline, kind: int, length: int, every: int = 7) -> Timeline:
    """Add a workout at 18:00, `length` minutes long, every few days."""
    start = timeline.nights["start"].iloc[::every].reset_index(drop=True) + pd.Timedelta(hours=18)
    end = start + pd.Timedelta(minutes=length)
    return replace(timeline, workouts=pd.DataFrame({"start": start, "end": end, "type": kind}))


def hours_of(timeline: Timeline) -> np.ndarray:
    index = pd.DatetimeIndex(timeline.minutes.index)
    return np.asarray(index.hour + index.minute / 60)


def regularity_of(value: float = 80.99, spread: float = 0) -> SleepRegularity:
    dates = pd.date_range("2025-01-06", periods=40)
    trend = pd.Series(value, index=dates)
    return SleepRegularity(value, value - spread, value + spread, 39, 0, trend)


def result_of(timeline: Timeline, regularity: SleepRegularity | None = None) -> BodyAge:
    result = body_age(timeline, regularity or regularity_of(), 40)
    assert isinstance(result, BodyAge)
    return result


def test_recommended_habits_change_nothing() -> None:
    result = result_of(timeline_of())

    assert list(result.parts) == ["heart_rate", "steps", "sleep", "regularity"]
    assert result.parts["heart_rate"].value == 72
    assert result.parts["steps"].value == pytest.approx(8000)
    assert result.parts["sleep"].value == 7
    assert result.difference == pytest.approx(0, abs=1e-9)
    assert result.age == 40
    assert result.trend.iloc[-1] == pytest.approx(0, abs=1e-9)
    assert result.low < 0 < result.high


@pytest.mark.parametrize(
    ("habit", "value", "years"),
    [
        ("heart_rate", 82, 10 * np.log(1.09)),
        ("steps", 3553, 10 * np.log(1 / 0.55) + 0.081),
        ("steps", 10901, 10 * np.log(0.47 / 0.55) + 0.081),
        ("strength", 0, 10 * np.log(1 / 0.83)),
        ("strength", 20, 5 * np.log(1 / 0.83)),
        ("strength", 200, 0),
        ("sleep", 5, 10 * np.log(1.29)),
        ("sleep", 6, 5 * np.log(1.29)),
        ("sleep", 9, 0),
        ("regularity", 65.10, 10 * np.log(1 / 0.75)),
        ("regularity", 89.80, 10 * np.log(0.70 / 0.75)),
        ("weight", 22, 0),
        ("weight", 28.75, 10 * np.log(1.20)),
    ],
)
def test_years_follow_the_studies(habit: Habit, value: float, years: float) -> None:
    assert CURVES[habit].years(value) == pytest.approx(years, abs=0.002)


def test_parts_and_trend_add_up() -> None:
    timeline = with_workouts(timeline_of(82, 5801), kind=52, length=20)
    result = body_age(timeline, regularity_of(75.62), 40, body_mass_index=28.75)
    assert isinstance(result, BodyAge)

    assert list(result.parts) == list(CURVES)
    assert sum(part.years for part in result.parts.values()) == pytest.approx(result.difference)
    assert result.trend.iloc[-1] == pytest.approx(result.difference, abs=0.05)


def test_nothing_is_assumed_beyond_the_people_of_the_studies() -> None:
    far = result_of(timeline_of(40, 30_000), regularity_of(99))
    edge = result_of(timeline_of(45, 10_901), regularity_of(89.8))
    assert far.difference == pytest.approx(edge.difference)
    assert far.parts["heart_rate"].value == 40


def test_older_people_need_fewer_steps() -> None:
    result = body_age(timeline_of(steps=6000), regularity_of(), 60)
    assert isinstance(result, BodyAge)
    assert result.parts["steps"].years == pytest.approx(0)


def test_strength_counts_only_for_those_who_record_workouts() -> None:
    timeline = timeline_of(days=42)
    trained = result_of(with_workouts(timeline, kind=52, length=30))
    swimmer = result_of(with_workouts(timeline, kind=14, length=30))

    assert "strength" not in result_of(timeline).parts
    assert trained.parts["strength"].value == pytest.approx(30)
    assert swimmer.parts["strength"].value == 0


def test_training_without_steps_counts_as_walking() -> None:
    timeline = timeline_of()
    swimmer = result_of(with_workouts(timeline, kind=14, length=30, every=1))
    lifter = result_of(with_workouts(timeline, kind=52, length=30, every=1))

    assert swimmer.parts["steps"].value == pytest.approx(8000 + 30 * 100)
    assert lifter.parts["steps"].value == pytest.approx(8000)


def test_resting_means_awake_and_still() -> None:
    timeline = timeline_of()
    minutes, hour = timeline.minutes, hours_of(timeline)
    after_walk = (hour >= 13) & (hour < 13 + 5 / 60)
    training = (hour >= 18) & (hour < 19)
    minutes.loc[after_walk, "heart_rate"] = 150
    minutes.loc[training, "workout"] = True
    minutes.loc[(hour >= 18) & (hour < 20), "heart_rate"] = 150
    # Awake in bed for most of the night, with a slow heart
    minutes.loc[hour < 6, "state"] = "awake"
    minutes.loc[(hour >= 7) & (hour < 12), "heart_rate"] = np.nan

    assert result_of(timeline).parts["heart_rate"].value == 72


def test_incomplete_days_and_trips_do_not_lower_the_steps() -> None:
    timeline = timeline_of(steps=8000)
    minutes = timeline.minutes
    monday = pd.DatetimeIndex(minutes.index).day_of_week == 0
    half = monday & (hours_of(timeline) >= 12)
    minutes.loc[half, "state"] = "unknown"
    minutes.loc[half, ["steps", "heart_rate"]] = 0, np.nan
    timeline.nights.loc[timeline.nights.index[20:25], "away"] = True
    minutes.loc[timeline.away_minutes(), "steps"] = 0
    result = result_of(timeline)

    assert result.parts["steps"].value == pytest.approx(8000)
    assert result.days < 34


def test_interval_grows_with_varying_days() -> None:
    timeline = timeline_of()
    noise = np.repeat(np.random.default_rng(0).normal(1, 0.5, 40).clip(0), 1440)
    varied = replace(timeline, minutes=timeline.minutes.copy())
    varied.minutes["steps"] *= noise
    calm, wide = result_of(timeline).parts["steps"], result_of(varied).parts["steps"]
    assert wide.high - wide.low > 1.2 * (calm.high - calm.low)


def test_reasons() -> None:
    missing = NotCalculable("3 of 14 pairs of complete days needed")
    assert body_age(timeline_of(), missing) == missing

    without_steps = timeline_of()
    without_steps.minutes["steps"] = np.nan
    assert body_age(without_steps, regularity_of()) == NotCalculable(
        "0 of 14 days with steps needed"
    )
    without_rate = timeline_of()
    without_rate.minutes["heart_rate"] = np.nan
    assert body_age(without_rate, regularity_of()) == NotCalculable(
        "0 of 14 days with a resting heart rate needed"
    )
