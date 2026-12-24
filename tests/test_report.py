from datetime import date, timedelta
from zoneinfo import ZoneInfo

import pandas as pd
import pytest

from strapsight.metrics.body_age import BodyAge
from strapsight.metrics.chronotype import Chronotype
from strapsight.metrics.heart_rate_rhythm import HeartRateRhythm
from strapsight.metrics.regularity import SleepRegularity
from strapsight.metrics.sleep_debt import SleepDebt, sleep_debt
from strapsight.metrics.social_jet_lag import FreeDays, SocialJetLag
from strapsight.report import Preferences, Report, analyse, make_report
from strapsight.result import NotCalculable
from strapsight.synthetic import Person, Trip, make_export
from strapsight.timeline import Timeline, build_timeline
from tests.conftest import read

BERLIN = ZoneInfo("Europe/Berlin")


@pytest.fixture(scope="module")
def timeline(tables: dict[str, pd.DataFrame]) -> Timeline:
    timeline = build_timeline(tables, BERLIN)
    assert isinstance(timeline, Timeline)
    return timeline


def report_of(timeline: Timeline, preferences: Preferences | None = None) -> Report:
    report = make_report(timeline, preferences)
    assert isinstance(report, Report)
    return report


def test_whole_export_gives_every_metric(tables: dict[str, pd.DataFrame]) -> None:
    report = analyse(tables, BERLIN)

    assert isinstance(report, Report)
    assert isinstance(report.regularity, SleepRegularity)
    assert isinstance(report.social_jet_lag, SocialJetLag)
    assert isinstance(report.chronotype, Chronotype)
    assert isinstance(report.sleep_debt, SleepDebt)
    assert isinstance(report.rhythm, HeartRateRhythm)
    assert isinstance(report.rhythm_with_workouts, HeartRateRhythm)
    assert report.rhythm_with_workouts.mean.value > report.rhythm.mean.value


def test_nights_are_in_the_local_time_of_the_place(timeline: Timeline) -> None:
    nights = report_of(timeline).nights
    hours_after_midnight = (nights["end"] - nights.index.to_series()).dt.total_seconds() / 3600

    assert nights["away"].any()
    assert hours_after_midnight.between(4, 12).all()


def test_average_night_is_the_mean_length_of_all_nights(timeline: Timeline) -> None:
    report = report_of(timeline)
    minutes = (timeline.nights["end"] - timeline.nights["start"]).dt.total_seconds() / 60

    assert report.average_night == pytest.approx(minutes.sum() / len(minutes) / 60)
    assert 7 < report.average_night < 8


def test_preferences_reach_the_metrics(timeline: Timeline) -> None:
    preferences = Preferences(FreeDays(frozenset({0, 1, 2})), sleep_target=6.5)
    report = report_of(timeline, preferences)

    assert isinstance(report.sleep_debt, SleepDebt)
    assert report.sleep_debt.target == 6.5
    assert isinstance(report.social_jet_lag, SocialJetLag)
    midpoints = report.social_jet_lag.midpoints
    assert set(pd.DatetimeIndex(midpoints.index[midpoints["free"]]).day_of_week) == {0, 1, 2}


def test_period_is_cut_at_whole_nights(timeline: Timeline) -> None:
    first, last = date(2025, 10, 6), date(2025, 11, 16)
    report = report_of(timeline, Preferences(first_day=first, last_day=last))
    whole = sleep_debt(timeline)
    assert isinstance(report.sleep_debt, SleepDebt)
    assert isinstance(whole, SleepDebt)

    # The same sleep as in the full recording: no night cut in two, none counted as a nap
    part = report.sleep_debt.daily_sleep[pd.Timestamp(first) :]
    pd.testing.assert_series_equal(
        part, whole.daily_sleep[pd.Timestamp(first) : pd.Timestamp(last)], check_freq=False
    )
    assert report.nights.index[0] >= pd.Timestamp(first)
    assert report.nights.index[-1] <= pd.Timestamp(last)
    assert report.quality.days.index[-1] == pd.Timestamp(last)


def test_open_periods(timeline: Timeline) -> None:
    whole = report_of(timeline).nights
    late = report_of(timeline, Preferences(first_day=date(2025, 11, 1))).nights
    early = report_of(timeline, Preferences(last_day=date(2025, 10, 31))).nights

    assert len(late) + len(early) == len(whole)


@pytest.mark.parametrize("days", [1, 2, 7, 20])
def test_short_periods_give_reasons_and_no_errors(timeline: Timeline, days: int) -> None:
    first = date(2025, 9, 5)  # the longer ones include the start of the trip
    last = first + timedelta(days=days - 1)
    report = report_of(timeline, Preferences(first_day=first, last_day=last))

    assert isinstance(report.social_jet_lag, NotCalculable)
    assert isinstance(report.rhythm, NotCalculable)


def test_period_inside_a_trip_and_wrong_home_zone_are_explained(
    timeline: Timeline, tables: dict[str, pd.DataFrame]
) -> None:
    trip = Preferences(first_day=date(2025, 9, 12), last_day=date(2025, 9, 19))
    elsewhere = analyse(tables, ZoneInfo("Asia/Tokyo"))
    assert isinstance(elsewhere, Report)
    for report in (report_of(timeline, trip), elsewhere):
        assert report.nights["away"].all()
        assert report.regularity == NotCalculable("0 of 14 pairs of complete days needed")
        assert isinstance(report.rhythm, NotCalculable)
        assert report.recap.latest_night is None


def test_long_trip_leaves_no_interval_empty() -> None:
    abroad = Trip(date(2025, 8, 26), date(2026, 1, 1), "America/New_York")
    report = analyse(read(make_export(Person(trip=abroad))), BERLIN)
    assert isinstance(report, Report)
    regularity, age = report.regularity, report.body_age
    assert isinstance(regularity, SleepRegularity)
    assert isinstance(age, BodyAge)
    assert regularity.low < regularity.value < regularity.high
    assert age.low < age.difference < age.high


def test_empty_period_and_unusable_export_are_explained(timeline: Timeline) -> None:
    future = Preferences(first_day=date(2030, 1, 1))
    assert make_report(timeline, future) == NotCalculable("no night was recorded in this period")

    short = read(make_export(Person(days=5, trip=None)))
    assert isinstance(analyse(short, BERLIN), NotCalculable)


def test_export_without_heart_rate_still_gives_a_report(tables: dict[str, pd.DataFrame]) -> None:
    report = analyse(tables | {"HEARTRATE_AUTO": tables["HEARTRATE_AUTO"].iloc[:0]}, BERLIN)

    assert isinstance(report, Report)
    assert isinstance(report.sleep_debt, SleepDebt)
    assert isinstance(report.social_jet_lag, SocialJetLag)
    assert isinstance(report.rhythm, NotCalculable)
