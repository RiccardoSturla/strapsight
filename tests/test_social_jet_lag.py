from dataclasses import replace
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import pytest

from strapsight.ingest.dates import DateShift
from strapsight.metrics.social_jet_lag import FreeDays, SocialJetLag, social_jet_lag
from strapsight.result import NotCalculable
from strapsight.synthetic import Person, make_export
from strapsight.timeline import Timeline, build_timeline
from tests.conftest import read

MONDAY = "2025-01-06"


def nights_of(midpoints: list[float], first: str = MONDAY, offset: int = 60) -> Timeline:
    """Build one 8-hour night per day around each midpoint, in hours after local midnight."""
    dates = pd.date_range(first, periods=len(midpoints))
    middle = dates + pd.to_timedelta(midpoints, unit="h") - pd.Timedelta(minutes=offset)
    nights = pd.DataFrame(
        {
            "start": middle.tz_localize("UTC") - pd.Timedelta(hours=4),
            "end": middle.tz_localize("UTC") + pd.Timedelta(hours=4),
            "utc_offset": offset,
            "away": False,
        },
        index=dates,
    )
    return Timeline(pd.DataFrame(), nights, DateShift(0, 0, 0, None), 0, 1, 0)


def result_of(timeline: Timeline, free_days: FreeDays | None = None) -> SocialJetLag:
    result = social_jet_lag(timeline, free_days)
    assert isinstance(result, SocialJetLag)
    return result


def test_exact_difference_is_recovered() -> None:
    result = result_of(nights_of([3.0, 3.0, 3.0, 3.0, 3.0, 4.5, 4.5] * 6))

    assert result.value == pytest.approx(1.5)
    assert (result.low, result.high) == pytest.approx((1.5, 1.5))
    assert (result.free_midpoint, result.work_midpoint) == pytest.approx((4.5, 3.0))


def test_midpoints_on_both_sides_of_midnight_are_averaged_correctly() -> None:
    result = result_of(nights_of([-0.5, 0.5, -0.5, 0.5, 0.0, 1.0, 1.0] * 6))

    assert result.work_midpoint == pytest.approx(0.0)
    assert result.value == pytest.approx(1.0)


def test_earlier_sleep_on_free_days_is_negative() -> None:
    assert result_of(nights_of(([4.0] * 5 + [3.0] * 2) * 6)).value == pytest.approx(-1.0)


def test_free_days_can_be_changed() -> None:
    # Free on Monday and Tuesday, plus one week of holidays
    midpoints = ([5.0] * 2 + [3.0] * 5) * 6
    midpoints[14:21] = [5.0] * 7
    holidays = ((date(2025, 1, 20), date(2025, 1, 26)),)
    result = result_of(nights_of(midpoints), FreeDays(frozenset({0, 1}), holidays))

    assert result.value == pytest.approx(2.0)
    assert result.midpoints["free"].sum() == 5 * 2 + 7


def test_trips_are_left_out() -> None:
    timeline = nights_of([3.0, 3.0, 3.0, 3.0, 3.0, 4.0, 4.0] * 7)
    timeline.nights.loc[timeline.nights.index[14:21], "away"] = True
    timeline.nights.loc[timeline.nights["away"], ["start", "end"]] += pd.Timedelta(hours=7)

    result = result_of(timeline)
    assert result.value == pytest.approx(1.0)
    assert len(result.midpoints) == 42


@pytest.mark.parametrize("first_day", [date(2025, 10, 1), date(2026, 3, 1)])
def test_generated_nights_are_recovered_across_clock_changes(first_day: date) -> None:
    export = make_export(Person(first_day=first_day, days=45, trip=None))
    berlin = ZoneInfo("Europe/Berlin")
    timeline = build_timeline(read(export), berlin)
    assert isinstance(timeline, Timeline)
    result = result_of(timeline)

    # The true midpoints of these nights, not the parameter they were drawn from
    true = {}
    for night in export.nights:
        middle = night.start + (night.end - night.start) / 2
        midnight = datetime.combine(night.wake_date, time(), berlin).astimezone(UTC)
        true[pd.Timestamp(night.wake_date)] = (middle - midnight) / timedelta(hours=1)
    expected = pd.Series(true)[result.midpoints.index]
    weekend = pd.DatetimeIndex(expected.index).day_of_week >= 5

    assert np.abs(result.midpoints["midpoint"] - expected).max() < 2 / 60
    difference = expected[weekend].mean() - expected[~weekend].mean()
    assert result.value == pytest.approx(difference, abs=1 / 60)


def test_interval_contains_the_true_delay_for_most_people() -> None:
    noise = np.random.default_rng(0).normal(0, 0.8, (100, 140))
    delay = 1.25 * (np.arange(140) % 7 >= 5)
    results = [result_of(nights_of(list(3 + delay + person))) for person in noise]

    assert np.mean([result.low <= 1.25 <= result.high for result in results]) >= 0.88
    assert np.mean([result.value for result in results]) == pytest.approx(1.25, abs=0.05)


def test_missing_nights_do_not_count() -> None:
    timeline = nights_of([3.0, 3.0, 3.0, 3.0, 3.0, 4.0, 4.0] * 8)
    timeline = replace(timeline, nights=timeline.nights.drop(timeline.nights.index[[8, 9, 23, 33]]))
    result = result_of(timeline)

    assert (result.value, result.low, result.high) == pytest.approx((1.0, 1.0, 1.0))


def test_interval_is_wider_when_nights_vary() -> None:
    noise = np.random.default_rng(0).normal(0, 1, 140)
    steady = np.array([3.0, 3.0, 3.0, 3.0, 3.0, 4.0, 4.0] * 20)
    varied = result_of(nights_of(list(steady + noise)))
    calm = result_of(nights_of(list(steady + noise / 4)))

    assert varied.high - varied.low > 3 * (calm.high - calm.low)


@pytest.mark.parametrize(
    ("days", "free_days", "reason"),
    [
        (21, FreeDays(), "6 of 8 nights before free days needed"),
        (28, FreeDays(frozenset(range(2, 7))), "8 of 20 nights before workdays needed"),
    ],
)
def test_too_few_nights_are_explained(days: int, free_days: FreeDays, reason: str) -> None:
    assert social_jet_lag(nights_of([3.0] * days), free_days) == NotCalculable(reason)
