from datetime import date
from zoneinfo import ZoneInfo

import pandas as pd
import pytest

from strapsight.quality import QualityReport, assess_quality
from strapsight.synthetic import Person, SyntheticExport, make_export
from strapsight.timeline import Timeline, build_timeline
from tests.conftest import read


def report_on(tables: dict[str, pd.DataFrame]) -> QualityReport:
    timeline = build_timeline(tables, ZoneInfo("Europe/Berlin"))
    assert isinstance(timeline, Timeline)
    return assess_quality(timeline)


@pytest.fixture(scope="module")
def report(tables: dict[str, pd.DataFrame]) -> QualityReport:
    return report_on(tables)


def test_every_day_of_the_recording_is_listed(
    export: SyntheticExport, report: QualityReport
) -> None:
    days = report.days.index

    assert len(days) == export.person.days
    assert days[0].date() == export.person.first_day
    assert days.is_unique


def test_missing_nights_are_reported(export: SyntheticExport, report: QualityReport) -> None:
    recorded = {night.wake_date for night in export.nights if night.recorded}

    assert {day.date() for day in report.days.index[report.days["night"]]} == recorded


def test_only_a_trip_starts_a_new_period_not_a_clock_change(report: QualityReport) -> None:
    assert [(zone.from_home, zone.away) for zone in report.zones] == [
        (0, False),
        (-360, True),
        (0, False),
    ]
    assert report.zones[-1].last_night > date(2025, 10, 26)  # the clocks went back that day
    assert sum(zone.nights for zone in report.zones) == report.days["night"].sum()


def test_incomplete_days_have_a_reason(export: SyntheticExport, report: QualityReport) -> None:
    trip = export.person.trip
    assert trip
    problem = report.days["problem"]

    assert ((report.days["known"] < 0.8) == (problem != "")).all()
    assert problem[pd.Timestamp(trip.departure)] == "time zone or clock changed"
    before_trip = [
        pd.Timestamp(night.wake_date)
        for night in export.nights
        if not night.recorded and night.wake_date < trip.departure
    ]
    assert before_trip
    assert (problem[before_trip] == "strap charging or not worn").all()


def test_complete_recording_has_no_problems() -> None:
    person = Person(days=21, trip=None, missing_night_share=0, evening_charge_share=0)
    report = report_on(read(make_export(person)))

    assert (report.days["known"] == 1).all()
    assert (report.days["problem"] == "").all()
    assert (report.one_sided_nights, report.unplaced_nights, report.unworn_episodes) == (0, 0, 0)
