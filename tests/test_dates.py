import pandas as pd
import pytest

from strapsight.ingest.dates import DateShift, find_date_shift
from strapsight.result import NotCalculable
from strapsight.synthetic import Person, SyntheticExport, make_export
from tests.conftest import read

PERSON = Person(days=30, trip=None)


def reason(tables: dict[str, pd.DataFrame]) -> str:
    result = find_date_shift(tables)
    assert isinstance(result, NotCalculable)
    return result.reason


@pytest.mark.parametrize("days", [-1, 0, 1, 2])
def test_shift_is_measured_and_not_assumed(days: int) -> None:
    shift = find_date_shift(read(make_export(PERSON, sleep_minute_shift_days=days)))

    assert isinstance(shift, DateShift)
    assert shift.days == days
    assert shift.matching_nights == shift.compared_nights > 20
    assert shift.steps_minutes_asleep == 0


def test_shift_is_found_across_a_trip_and_a_clock_change(
    export: SyntheticExport, tables: dict[str, pd.DataFrame]
) -> None:
    shift = find_date_shift(tables)

    assert isinstance(shift, DateShift)
    assert shift.days == 1
    assert shift.compared_nights == sum(night.recorded for night in export.nights)


def test_sleep_files_that_do_not_match_are_refused() -> None:
    tables = read(make_export(PERSON, seed=1))
    tables["SLEEP"] = read(make_export(PERSON, seed=2))["SLEEP"]

    assert "agree on only" in reason(tables)


def test_dates_that_contradict_steps_are_refused() -> None:
    tables = read(make_export(PERSON))
    dates = pd.to_datetime(tables["SLEEP"]["date"]) + pd.Timedelta(days=1)
    tables["SLEEP"]["date"] = dates.dt.strftime("%Y-%m-%d")

    assert "steps" in reason(tables)


def test_export_without_steps_skips_that_check() -> None:
    tables = read(make_export(PERSON))
    shift = find_date_shift(tables | {"ACTIVITY_MINUTE": tables["ACTIVITY_MINUTE"].iloc[:0]})

    assert isinstance(shift, DateShift)
    assert shift.days == 1
    assert shift.steps_minutes_asleep is None


def test_a_few_nights_are_not_enough() -> None:
    person = Person(days=5, trip=None, missing_night_share=0)

    assert reason(read(make_export(person))).startswith("4 of 7 nights")
