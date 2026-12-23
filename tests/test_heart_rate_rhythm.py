from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import pytest

from strapsight.ingest.dates import DateShift
from strapsight.metrics.heart_rate_rhythm import HeartRateRhythm, heart_rate_rhythm
from strapsight.result import NotCalculable
from strapsight.synthetic import Person, make_export
from strapsight.timeline import Timeline, build_timeline
from tests.conftest import read


def timeline_of(
    days: int = 21,
    peak: float = 15.0,
    amplitude: float | np.ndarray = 10.0,
    interval: int = 5,
    offset: int = 60,
) -> Timeline:
    """Build exact cosines around 65 beats per minute, starting on a Monday."""
    local = pd.date_range("2025-01-06", periods=days * 1440 // interval, freq=f"{interval}min")
    hour = np.asarray(local.hour + local.minute / 60)
    size = np.repeat(np.broadcast_to(amplitude, days), 1440 // interval)
    minutes = pd.DataFrame(
        {
            "heart_rate": 65 + size * np.cos(2 * np.pi * (hour - peak) / 24),
            "utc_offset": float(offset),
            "workout": False,
        },
        index=(local - pd.Timedelta(minutes=offset)).tz_localize("UTC"),
    )
    midnights = minutes.index[:: 1440 // interval]
    nights = pd.DataFrame({"start": midnights, "end": midnights, "away": False})
    return Timeline(minutes, nights, DateShift(0, 0, 0, None), 0, interval, 0)


def between(timeline: Timeline, start: str, end: str) -> np.ndarray:
    """Return which minutes fall between two local clock times, on any day."""
    local = timeline.minutes.index + pd.to_timedelta(timeline.minutes["utc_offset"], unit="min")
    clock = pd.DatetimeIndex(local).strftime("%H:%M")
    return np.asarray((clock >= start) & (clock < end))


def result_of(timeline: Timeline, include_workouts: bool = False) -> HeartRateRhythm:
    result = heart_rate_rhythm(timeline, include_workouts)
    assert isinstance(result, HeartRateRhythm)
    return result


def values(result: HeartRateRhythm) -> tuple[float, float, float]:
    return result.mean.value, result.amplitude.value, result.peak_hour.value


@pytest.mark.parametrize("offset", [-300, 60, 540])
@pytest.mark.parametrize("interval", [1, 5, 15, 30])
def test_exact_curve_is_recovered(interval: int, offset: int) -> None:
    result = result_of(timeline_of(interval=interval, offset=offset))

    assert values(result) == pytest.approx((65, 10, 15), abs=0.02)
    assert result.explained == pytest.approx(1, abs=1e-3)
    assert result.days == 21


def test_missing_hours_do_not_move_the_curve() -> None:
    timeline = timeline_of()
    timeline.minutes.loc[between(timeline, "19:00", "21:00"), "heart_rate"] = np.nan

    assert values(result_of(timeline)) == pytest.approx((65, 10, 15), abs=0.02)


def test_workouts_and_the_hour_after_are_left_out() -> None:
    timeline = timeline_of()
    workout = between(timeline, "18:00", "19:00")
    timeline.minutes["workout"] = workout
    timeline.minutes.loc[workout, "heart_rate"] += 60
    timeline.minutes.loc[between(timeline, "19:00", "20:00"), "heart_rate"] += 20

    assert values(result_of(timeline)) == pytest.approx((65, 10, 15), abs=0.02)
    included = result_of(timeline, include_workouts=True)
    assert included.mean.value == pytest.approx(65 + 80 / 24, abs=0.02)
    assert included.peak_hour.value > 15.5
    assert included.explained < 0.9


@pytest.mark.parametrize("peak", [0, 12])
def test_peak_interval_goes_around_the_clock(peak: int) -> None:
    timeline = timeline_of(days=28, peak=peak - 0.5)
    later = timeline_of(days=28, peak=peak + 0.5)
    odd = np.repeat(np.arange(28) % 2 == 1, 1440 // 5)
    timeline.minutes.loc[odd, "heart_rate"] = later.minutes.loc[odd, "heart_rate"]
    result = result_of(timeline).peak_hour

    def distance(hour: float) -> float:
        return (hour - peak + 12) % 24 - 12

    assert distance(result.value) == pytest.approx(0, abs=0.02)
    assert -0.5 <= distance(result.low) < 0 < distance(result.high) <= 0.5


def test_trips_are_left_out() -> None:
    timeline = timeline_of(days=28)
    timeline.nights.loc[timeline.nights.index[1:3], "away"] = True
    away = timeline.away_minutes()
    assert away.any()
    timeline.minutes.loc[away, "heart_rate"] += 40

    result = result_of(timeline)
    assert values(result) == pytest.approx((65, 10, 15), abs=0.02)
    assert result.days == 25  # from the last midnight at home to the next one


@pytest.mark.parametrize(
    ("start", "end", "days"),
    [("09:00", "12:00", 20), ("09:00", "12:15", 19), ("00:00", "03:15", 19)],
)
def test_days_with_a_long_gap_do_not_count(start: str, end: str, days: int) -> None:
    timeline = timeline_of(days=20)
    day = np.repeat(np.arange(20) == 9, 1440 // 5)
    timeline.minutes.loc[day & between(timeline, start, end), "heart_rate"] = np.nan

    result = result_of(timeline)
    assert result.days == days
    # Identical days leave no uncertainty, and a missing one does not count as zero
    assert (result.mean.low, result.mean.high) == pytest.approx((65, 65), abs=0.02)


def test_days_with_many_short_gaps_do_not_count() -> None:
    timeline = timeline_of(days=20)
    day = np.repeat(np.arange(20) == 9, 1440 // 5)
    for start, end in (("08:00", "10:30"), ("12:00", "14:30")):
        timeline.minutes.loc[day & between(timeline, start, end), "heart_rate"] = np.nan

    assert result_of(timeline).days == 19


def test_too_few_days_are_explained() -> None:
    reason = "13 of 14 days with enough heart rate needed"
    assert heart_rate_rhythm(timeline_of(days=13)) == NotCalculable(reason)

    empty = timeline_of()
    empty.minutes["heart_rate"] = np.nan
    reason = "0 of 14 days with enough heart rate needed"
    assert heart_rate_rhythm(empty) == NotCalculable(reason)


def test_interval_contains_the_true_amplitude_for_most_people() -> None:
    rng = np.random.default_rng(0)
    results = [
        result_of(timeline_of(days=70, amplitude=rng.normal(10, 3, 70), interval=30)).amplitude
        for _ in range(60)
    ]

    assert np.mean([result.low <= 10 <= result.high for result in results]) >= 0.8
    assert np.mean([result.value for result in results]) == pytest.approx(10, abs=0.15)


@pytest.mark.parametrize("interval", [1, 5])
def test_synthetic_person_is_recovered(interval: int) -> None:
    person = Person(days=60, heart_rate_interval=interval)
    timeline = build_timeline(read(make_export(person)), ZoneInfo(person.home_zone))
    assert isinstance(timeline, Timeline)
    result = result_of(timeline)

    assert result.mean.value == pytest.approx(person.heart_rate_mean, abs=0.3)
    assert result.amplitude.value == pytest.approx(person.heart_rate_amplitude, abs=0.4)
    assert result.peak_hour.value == pytest.approx(person.heart_rate_peak_hour, abs=0.2)
    assert result_of(timeline, include_workouts=True).mean.value > result.mean.value
