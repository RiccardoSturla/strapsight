from dataclasses import replace

import numpy as np
import pandas as pd
import pytest

from strapsight.metrics.chronotype import Chronotype, chronotype
from strapsight.metrics.social_jet_lag import FreeDays
from strapsight.result import NotCalculable
from tests.test_social_jet_lag import nights_of


def result_of(midpoints: list[float], free_days: FreeDays | None = None) -> Chronotype:
    result = chronotype(nights_of(midpoints), free_days)
    assert isinstance(result, Chronotype)
    return result


def test_only_nights_before_free_days_count() -> None:
    result = result_of([2.0] * 5 + [4.0, 5.0] + ([2.0] * 5 + [4.0, 5.0]) * 5)

    assert result.value == pytest.approx(4.5)
    assert result.nights == 12
    assert result.low <= 4.5 <= result.high
    assert result_of(([5.0] + [2.0] * 6) * 8, FreeDays(frozenset({0}))).value == pytest.approx(5)


@pytest.mark.parametrize(
    ("midpoint", "bird"),
    [
        (-1.0, "skylark"),
        (2.39, "skylark"),
        (2.41, "robin"),
        (3.44, "nightingale"),
        (4.25, "nightingale"),
        (4.3, "nightjar"),
        (6.0, "nightjar"),
        (6.1, "owl"),
    ],
)
def test_groups_follow_the_values_of_the_study(midpoint: float, bird: str) -> None:
    assert result_of([midpoint] * 42).bird == bird


def test_trips_and_missing_nights_are_left_out() -> None:
    timeline = nights_of([3.0] * 5 + [4.0, 4.0] + ([3.0] * 5 + [4.0, 4.0]) * 6)
    timeline.nights.loc[timeline.nights.index[:7], "away"] = True
    timeline.nights.loc[timeline.nights["away"], ["start", "end"]] += pd.Timedelta(hours=7)
    result = chronotype(replace(timeline, nights=timeline.nights.drop(timeline.nights.index[12])))

    assert isinstance(result, Chronotype)
    assert (result.value, result.low, result.high) == pytest.approx((4.0, 4.0, 4.0))
    assert result.nights == 11


def test_interval_contains_the_true_value_for_most_people() -> None:
    noise = np.random.default_rng(0).normal(0, 0.8, (100, 140))
    results = [result_of(list(4 + person)) for person in noise]

    assert np.mean([result.low <= 4 <= result.high for result in results]) >= 0.88


def test_too_few_nights_are_explained() -> None:
    reason = "6 of 8 nights before free days needed"
    assert chronotype(nights_of([3.0] * 21)) == NotCalculable(reason)
