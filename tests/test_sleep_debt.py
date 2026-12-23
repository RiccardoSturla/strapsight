from collections.abc import Sequence
from datetime import date
from io import StringIO
from zoneinfo import ZoneInfo

import pandas as pd
import pytest

from strapsight.ingest.dates import DateShift
from strapsight.metrics.sleep_debt import SleepDebt, sleep_debt
from strapsight.result import NotCalculable
from strapsight.synthetic import Person, make_export
from strapsight.timeline import Timeline, build_timeline
from tests.conftest import read

BERLIN = ZoneInfo("Europe/Berlin")


def timeline_of(
    hours: Sequence[float | None],
    naps: dict[int, tuple[str, float]] | None = None,
    offset: int = 60,
) -> Timeline:
    """Build nights that start at 23:00 local time, or are missing, and naps by day number."""
    dates = pd.date_range("2025-01-06", periods=len(hours))
    shift = pd.Timedelta(minutes=offset)
    index = pd.date_range(dates[0], dates[-1] + pd.Timedelta("22h"), freq="min") - shift
    state = pd.Series("awake", index=index.tz_localize("UTC")).astype("object")
    nights = {}
    for day, length in zip(dates, hours, strict=True):
        start = (day - pd.Timedelta(hours=1) - shift).tz_localize("UTC")
        if length is not None:
            end = start + pd.Timedelta(hours=length)
            state[(state.index >= start) & (state.index < end)] = "asleep"
            nights[day] = {"start": start, "end": end, "utc_offset": offset, "away": False}
    for number, (clock, length) in (naps or {}).items():
        start = (dates[number] + pd.Timedelta(clock) - shift).tz_localize("UTC")
        nap = (state.index >= start) & (state.index < start + pd.Timedelta(hours=length))
        state[nap] = "asleep"
    minutes = pd.DataFrame({"state": state, "utc_offset": float(offset)})
    table = pd.DataFrame.from_dict(nights, orient="index")
    return Timeline(minutes, table, DateShift(0, 0, 0, None), 0, 1, 0)


def result_of(timeline: Timeline, target: float = 8.0) -> SleepDebt:
    result = sleep_debt(timeline, target)
    assert isinstance(result, SleepDebt)
    return result


def test_shortfall_is_summed_over_the_last_two_weeks() -> None:
    result = result_of(timeline_of([4.0] * 6 + [7.0] * 14))

    assert result.value == pytest.approx(14.0)
    assert result.by_target == pytest.approx({7.0: 0.0, 8.0: 14.0, 9.0: 28.0})
    assert result.mean_sleep == pytest.approx(7.0)
    assert result.valid_days == 14


def test_long_nights_offset_short_ones() -> None:
    assert result_of(timeline_of([7.0, 9.0] * 10)).value == pytest.approx(0.0)
    assert result_of(timeline_of([9.0] * 20)).value == pytest.approx(-14.0)


def test_target_can_be_changed() -> None:
    result = result_of(timeline_of([7.0] * 20), target=7.5)

    assert result.target == 7.5
    assert result.value == pytest.approx(7.0)


def test_missing_nights_are_not_zero_hours() -> None:
    nights: list[float | None] = [7.0] * 20
    nights[10] = nights[15] = None
    # A nap on a day without a recorded night does not make the day valid
    result = result_of(timeline_of(nights, naps={15: ("14h", 1.0)}))

    assert result.value == pytest.approx(12.0)
    assert result.valid_days == 12
    assert result.nap_hours == 0
    assert result.trend.iloc[-1] == pytest.approx(result.value)


@pytest.mark.parametrize("offset", [-300, 60, 540])
def test_naps_count_for_their_local_date(offset: int) -> None:
    naps = {13: ("14h", 1.5), 14: ("20.5h", 0.5)}
    result = result_of(timeline_of([7.0] * 20, naps, offset))

    assert result.daily_sleep.iloc[[12, 13, 14, 15]].tolist() == pytest.approx([7, 8.5, 7.5, 7])
    assert result.nap_hours == pytest.approx(2.0)
    assert result.value == pytest.approx(12.0)


def test_too_few_nights_in_the_last_two_weeks() -> None:
    # Older nights do not replace the missing ones
    nights: list[float | None] = [7.0] * 20 + [None] * 3 + [7.0] * 11
    assert result_of(timeline_of(nights)).valid_days == 11

    nights[-1] = None
    assert sleep_debt(timeline_of(nights)) == NotCalculable("10 of 11 days with a night needed")


@pytest.mark.parametrize("first_day", [date(2025, 9, 1), date(2026, 3, 10)])
def test_daily_sleep_matches_the_totals_of_the_export(first_day: date) -> None:
    # A trip in September, a clock change in March
    trip = Person().trip if first_day.month == 9 else None
    person = Person(first_day=first_day, days=40, trip=trip)
    export = make_export(person)
    timeline = build_timeline(read(export), BERLIN)
    assert isinstance(timeline, Timeline)
    result = result_of(timeline)

    text = next(text for name, text in export.files.items() if name.startswith("SLEEP/"))
    summary = pd.read_csv(StringIO(text), escapechar="\\", index_col="date", parse_dates=True)
    stages = ["deepSleepTime", "shallowSleepTime", "REMTime"]
    totals = summary[stages].astype("float64").sum(axis=1) / 60
    found = result.daily_sleep.dropna()

    # The totals cover nights only. Every generated nap lasts 40 minutes.
    nap_days = found.index[summary["naps"].fillna("").ne("")[found.index]]
    if trip:  # the exact time of a nap between two time zones is unknown, so it is not counted
        assert pd.Timestamp(trip.departure) in nap_days
        nap_days = nap_days.drop([pd.Timestamp(trip.departure)])
    extra = (found - totals[found.index]) * 60

    assert len(found) >= 34
    assert len(nap_days) >= 3
    assert extra.tolist() == pytest.approx(
        [40 if day in nap_days else 0 for day in found.index], abs=1
    )
