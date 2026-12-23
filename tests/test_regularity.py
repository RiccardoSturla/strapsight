from datetime import timedelta
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import pytest
from numpy.typing import NDArray

from strapsight.ingest.dates import DateShift
from strapsight.metrics.bootstrap import block_weights, percentile_interval
from strapsight.metrics.regularity import SleepRegularity, sleep_regularity
from strapsight.result import NotCalculable
from strapsight.timeline import Timeline, build_timeline

DAY = 1440
NIGHT = np.r_[np.full(7 * 60, "asleep"), np.full(17 * 60, "awake")].astype("<U7")


def timeline_of(states: NDArray[np.str_], away_days: range = range(0)) -> Timeline:
    """Build a timeline with one night a day, starting at midnight, and an optional trip."""
    assert set(states) <= {"asleep", "awake", "unknown"}  # NumPy silently cuts longer text
    index = pd.date_range("2025-01-01", periods=len(states), freq="min", tz="UTC")
    start = pd.Series(index[::DAY])
    away = np.isin(np.arange(len(start)), away_days)
    nights = pd.DataFrame({"start": start, "end": start + timedelta(hours=7), "away": away})
    minutes = pd.DataFrame({"state": states}, index=index)
    return Timeline(minutes, nights, DateShift(0, 0, 0, None), 0, 1, 0)


def regularity(states: NDArray[np.str_]) -> SleepRegularity:
    result = sleep_regularity(timeline_of(states))
    assert isinstance(result, SleepRegularity)
    return result


def irregular_days(days: int, seed: int = 0) -> NDArray[np.str_]:
    """Return days on which sleep moves by a random number of minutes."""
    shifts = np.random.default_rng(seed).integers(-90, 90, days)
    return np.concatenate([np.roll(NIGHT, shift) for shift in shifts])


def published_formula(states: NDArray[np.str_]) -> float:
    """Return the index of Phillips et al. (2017), over all pairs of known minutes."""
    first, second = states[:-DAY], states[DAY:]
    known = (first != "unknown") & (second != "unknown")
    return float(200 * ((first == second)[known].mean() - 0.5))


def test_identical_days_score_100() -> None:
    result = regularity(np.tile(NIGHT, 30))

    assert (result.value, result.low, result.high) == (100, 100, 100)
    assert result.day_pairs == 29


def test_opposite_days_score_minus_100() -> None:
    two_days = np.r_[np.full(DAY, "asleep"), np.full(DAY, "awake")]

    assert regularity(np.tile(two_days, 15)).value == -100


def test_complete_data_give_the_published_value() -> None:
    states = irregular_days(60)
    result = regularity(states)

    assert result.value == pytest.approx(published_formula(states))
    assert result.low < result.value < result.high


def test_evening_charging_does_not_bias_the_index() -> None:
    complete = irregular_days(120)
    states = complete.reshape(-1, DAY).copy()
    charging = np.random.default_rng(1).random(len(states)) < 0.7
    states[charging, 17 * 60 : 21 * 60] = "unknown"
    truth = published_formula(complete)

    assert regularity(states.ravel()).value == pytest.approx(truth, abs=0.1)
    # Dropping the same minutes from the published formula makes sleep look less regular.
    assert published_formula(states.ravel()) < truth - 1


def test_unknown_is_not_compared_as_a_state() -> None:
    states = np.tile(NIGHT, 30).reshape(-1, DAY)
    states[::3, 600:800] = "unknown"

    assert regularity(states.ravel()).value == 100


def test_too_little_data_is_explained() -> None:
    few_days = sleep_regularity(timeline_of(np.tile(NIGHT, 10)))
    never_worn = np.tile(np.r_[NIGHT[:-60], np.full(60, "unknown")], 30)

    assert few_days == NotCalculable("9 of 14 pairs of complete days needed")
    result = sleep_regularity(timeline_of(never_worn))
    assert isinstance(result, NotCalculable)
    assert "never worn" in result.reason


def test_trend_follows_a_change_in_habits() -> None:
    trend = regularity(np.r_[np.tile(NIGHT, 40), irregular_days(40)]).trend

    assert trend.iloc[:27].isna().all()
    assert trend.iloc[27] == 100
    assert trend.iloc[-1] < 95


def test_a_trip_does_not_change_the_index() -> None:
    days = np.tile(NIGHT, 40).reshape(-1, DAY).copy()
    days[20:25] = np.roll(NIGHT, 6 * 60)
    result = sleep_regularity(timeline_of(days.ravel(), away_days=range(20, 25)))

    assert isinstance(result, SleepRegularity)
    assert result.value == 100
    assert result.away_day_pairs == 7


def test_trip_minutes_include_the_travel(tables: dict[str, pd.DataFrame]) -> None:
    timeline = build_timeline(tables, ZoneInfo("Europe/Berlin"))
    assert isinstance(timeline, Timeline)
    away, nights = timeline.away_minutes(), timeline.nights
    result = sleep_regularity(timeline)
    assert isinstance(result, SleepRegularity)

    first = nights["away"].to_numpy().argmax()
    left_home = nights["end"].iloc[first - 1]
    assert not away[left_home - timedelta(minutes=1)]
    assert away[left_home]
    assert away[nights.loc[nights["away"], "start"]].all()
    assert not away[nights.loc[~nights["away"], "start"]].any()
    assert result.away_day_pairs == pytest.approx(nights["away"].sum() + 2, abs=2)


def test_intervals_cover_the_truth_when_days_are_similar() -> None:
    rng, days, simulations = np.random.default_rng(0), 200, 400
    series = np.zeros((simulations, days))
    noise = rng.normal(size=(simulations, days))
    series[:, 0] = noise[:, 0]
    for day in range(1, days):
        series[:, day] = 0.4 * series[:, day - 1] + noise[:, day]
    means = series @ block_weights(days).T / days

    covered = [low <= 0 <= high for low, high in map(percentile_interval, means)]
    # Slightly below 95% is a known limit of this method on short series.
    assert 0.87 < np.mean(covered) < 0.98
