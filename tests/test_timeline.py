from dataclasses import replace
from datetime import date, timedelta
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import pytest

from strapsight.result import NotCalculable
from strapsight.synthetic import Night, Person, SyntheticExport, Trip, make_export
from strapsight.timeline import Timeline, build_timeline
from tests.conftest import read

HOME = ZoneInfo("Europe/Berlin")


def build(tables: dict[str, pd.DataFrame], home_zone: ZoneInfo = HOME) -> Timeline:
    timeline = build_timeline(tables, home_zone)
    assert isinstance(timeline, Timeline)
    return timeline


@pytest.fixture(scope="module")
def timeline(tables: dict[str, pd.DataFrame]) -> Timeline:
    return build(tables)


def assert_true_nights(timeline: Timeline, nights: list[Night]) -> None:
    recorded = [night for night in nights if night.recorded]
    assert [day.date() for day in timeline.nights.index] == [night.wake_date for night in recorded]
    assert timeline.nights["start"].tolist() == [night.start for night in recorded]
    assert timeline.nights["end"].tolist() == [night.end for night in recorded]


def states(timeline: Timeline, start: object, end: object) -> set[str]:
    """Return the states between two moments, end excluded."""
    index = timeline.minutes.index
    return set(timeline.minutes.loc[(index >= start) & (index < end), "state"])


def test_true_nights_are_recovered(export: SyntheticExport, timeline: Timeline) -> None:
    assert_true_nights(timeline, export.nights)
    assert timeline.unplaced_nights == 0
    assert not timeline.nights["one_sided"].any()


@pytest.mark.parametrize("zone", ["America/New_York", "Asia/Tokyo", "Asia/Kolkata"])
def test_trips_are_recognised_from_the_offset(zone: str) -> None:
    trip = Trip(date(2025, 9, 3), date(2025, 9, 12), zone)
    export = make_export(Person(first_day=date(2025, 8, 20), days=35, trip=trip))
    timeline = build(read(export))

    assert_true_nights(timeline, export.nights)
    away = [day.date() for day in timeline.nights.index[timeline.nights["away"]]]
    recorded = [night.wake_date for night in export.nights if night.recorded]
    assert away == [day for day in recorded if trip.departure < day <= trip.back]


def test_time_between_zones_has_a_state_only_when_every_reading_agrees(
    export: SyntheticExport, tables: dict[str, pd.DataFrame], timeline: Timeline
) -> None:
    nights = timeline.nights
    first_away = nights["away"].to_numpy().argmax()
    left, arrived = nights["end"].iloc[first_away - 1], nights["start"].iloc[first_away]
    between = timeline.minutes.loc[left : arrived - timedelta(minutes=1)]

    sleep = tables["SLEEP_MINUTE"].query("stage != 'WAKE'")
    true_dates = pd.to_datetime(sleep["date"]) - timedelta(days=1)
    asleep = set(true_dates.dt.strftime("%Y-%m-%d") + " " + sleep["time"])
    heart_rate = tables["HEARTRATE_AUTO"]
    awake = set(heart_rate["date"] + " " + heart_rate["time"]) - asleep
    # Every hour from the offset at home (+2) to the one of the trip (-4)
    always_awake = [
        all(f"{moment + timedelta(hours=hours):%Y-%m-%d %H:%M}" in awake for hours in range(-4, 3))
        for moment in between.index
    ]

    assert between["utc_offset"].isna().all()
    assert between["heart_rate"].isna().all()
    assert ((between["state"] == "awake") == always_awake).all()
    assert 0.3 < np.mean(always_awake) < 1


def test_sleep_minutes_match_the_true_nights(export: SyntheticExport, timeline: Timeline) -> None:
    for night in export.nights:
        expected = {"asleep", "awake"} if night.recorded else {"unknown"}
        assert states(timeline, night.start, night.end) == expected


def test_minutes_without_any_record_are_unknown(timeline: Timeline) -> None:
    minutes = timeline.minutes
    at_night = pd.Series(False, index=minutes.index)
    for start, end in zip(timeline.nights["start"], timeline.nights["end"], strict=True):
        at_night.loc[start : end - timedelta(minutes=1)] = True
    # At night, SLEEP_MINUTE itself can report an awakening.
    awake = (minutes["state"] == "awake") & ~at_night & minutes["utc_offset"].notna()
    awake_without_heart_rate = awake & minutes["heart_rate"].isna()
    unknown_with_heart_rate = (minutes["state"] == "unknown") & minutes["heart_rate"].notna()

    assert not awake_without_heart_rate.any()
    assert not unknown_with_heart_rate.any()
    assert 0.02 < (minutes["state"] == "unknown").mean() < 0.15


def test_heart_rate_is_placed_at_the_right_moment(
    tables: dict[str, pd.DataFrame], timeline: Timeline
) -> None:
    at_home = timeline.minutes.loc[:"2025-09-08", "heart_rate"].dropna()
    local = pd.DatetimeIndex(at_home.index).tz_convert(HOME)
    labels = pd.DataFrame({"date": local.strftime("%Y-%m-%d"), "time": local.strftime("%H:%M")})
    written = labels.merge(tables["HEARTRATE_AUTO"], on=["date", "time"], how="left")

    assert len(at_home) > 40_000
    assert (written["heartRate"].to_numpy() == at_home.to_numpy()).all()


def test_autumn_clock_change_loses_nothing() -> None:
    person = Person(
        first_day=date(2025, 10, 10),
        days=25,
        trip=None,
        missing_night_share=0,
        evening_charge_share=0,
    )
    tables = read(make_export(person))
    timeline = build(tables)
    day, minutes = pd.Timestamp("2025-10-26"), timeline.minutes
    real_day = minutes.loc["2025-10-25 22:00":"2025-10-26 22:59"]
    written = tables["HEARTRATE_AUTO"].query("date == '2025-10-26'")

    assert timeline.nights.loc[[day, day + timedelta(days=1)], "utc_offset"].tolist() == [120, 60]
    assert not timeline.nights["away"].any()
    assert len(real_day) == 25 * 60
    assert (real_day["state"] != "unknown").all()
    assert real_day["heart_rate"].tolist() == written["heartRate"].tolist()

    # 24:10 must not be mistaken for 00:10 of the next day.
    next_day = minutes.loc["2025-10-26 23:00":"2025-10-27 22:59", "heart_rate"]
    written = tables["HEARTRATE_AUTO"].query("date == '2025-10-27'")
    assert next_day.tolist() == written["heartRate"].tolist()


def test_spring_clock_change_is_not_a_trip() -> None:
    person = Person(first_day=date(2025, 3, 15), days=30, trip=None)
    export = make_export(person)
    timeline = build(read(export))

    assert_true_nights(timeline, export.nights)
    assert timeline.nights["utc_offset"].unique().tolist() == [60, 120]
    assert not timeline.nights["away"].any()


def test_night_with_one_wrong_end_is_kept_and_flagged(tables: dict[str, pd.DataFrame]) -> None:
    changed = tables | {"SLEEP": tables["SLEEP"].copy()}
    row = changed["SLEEP"].index[changed["SLEEP"]["date"] == "2025-08-20"]
    changed["SLEEP"].loc[row, "start"] = "2025-08-19 20:07:00+0000"
    timeline = build(changed)

    assert timeline.nights.index[timeline.nights["one_sided"]] == pd.Timestamp("2025-08-20")
    assert timeline.nights.loc[pd.Timestamp("2025-08-20"), "utc_offset"] == 120
    assert timeline.unplaced_nights == 0


def test_night_without_a_plausible_zone_is_counted_and_left_out(
    tables: dict[str, pd.DataFrame],
) -> None:
    changed = tables | {"SLEEP": tables["SLEEP"].copy()}
    row = changed["SLEEP"].index[changed["SLEEP"]["date"] == "2025-08-20"]
    changed["SLEEP"].loc[row, ["start", "stop"]] = [
        "2025-08-19 20:07:00+0000",
        "2025-08-20 03:07:00+0000",
    ]
    timeline = build(changed)

    assert timeline.unplaced_nights == 1
    assert pd.Timestamp("2025-08-20") not in timeline.nights.index


@pytest.mark.parametrize("interval", [5, 30])
def test_less_frequent_heart_rate_still_shows_wear(interval: int) -> None:
    every_minute = Person(days=21, trip=None)
    full = build(read(make_export(every_minute)))
    sparse = build(read(make_export(replace(every_minute, heart_rate_interval=interval))))

    assert (full.recording_interval, sparse.recording_interval) == (1, interval)
    same = (full.minutes["state"] == sparse.minutes["state"]).mean()
    assert same > 0.99


@pytest.mark.parametrize("share_with_heart_rate", [0.0, 0.4, 0.6])
def test_sleep_recorded_on_the_charger_is_not_sleep(share_with_heart_rate: float) -> None:
    tables = read(make_export(Person(days=21, trip=None), sleep_minute_shift_days=0))
    charging = pd.date_range("2025-08-12 19:00", periods=50, freq="min")
    labels = pd.DataFrame(
        {"date": charging.strftime("%Y-%m-%d"), "time": charging.strftime("%H:%M")}
    )
    false_nap = labels.assign(stage="LIGHT")
    heart_rate = tables["HEARTRATE_AUTO"]
    removed = labels.iloc[int(50 * share_with_heart_rate) :]
    off = (heart_rate["date"] + heart_rate["time"]).isin(removed["date"] + removed["time"])
    added = labels.assign(heartRate=60)
    kept = pd.concat([heart_rate[~off], added.iloc[: 50 - len(removed)]]).drop_duplicates(
        ["date", "time"]
    )
    timeline = build(
        tables
        | {
            "SLEEP_MINUTE": pd.concat([tables["SLEEP_MINUTE"], false_nap], ignore_index=True),
            "HEARTRATE_AUTO": kept.reset_index(drop=True),
        }
    )
    start = pd.Timestamp("2025-08-12 17:00", tz="UTC")
    found = states(timeline, start, start + timedelta(minutes=50))

    if share_with_heart_rate > 0.5:
        assert (timeline.unworn_episodes, found) == (0, {"asleep"})
    else:
        assert timeline.unworn_episodes == 1
        assert "asleep" not in found
        assert "unknown" in found


def test_export_without_heart_rate_keeps_the_nights(
    export: SyntheticExport, tables: dict[str, pd.DataFrame]
) -> None:
    timeline = build(tables | {"HEARTRATE_AUTO": tables["HEARTRATE_AUTO"].iloc[:0]})

    assert_true_nights(timeline, export.nights)
    assert "unknown" in set(timeline.minutes["state"])


def test_export_without_a_date_shift_works_too() -> None:
    export = make_export(Person(days=21, trip=None), sleep_minute_shift_days=0)

    assert_true_nights(build(read(export)), export.nights)


def test_missing_date_shift_explains_why() -> None:
    result = build_timeline(read(make_export(Person(days=5, trip=None))), HOME)

    assert isinstance(result, NotCalculable)
    assert "nights" in result.reason


def test_workouts_are_placed_in_universal_time() -> None:
    tables = read(make_export(Person(days=21, trip=None)))
    sport = pd.DataFrame(
        {
            "type": 1,
            "startTime": ["2025-08-12 17:00:20+0000", "2030-01-01 10:00:00+0000"],
            "sportTime(s)": [90, 600],
        }
    )
    timeline = build(tables | {"SPORT": sport})
    workout = timeline.minutes["workout"]
    first = pd.Timestamp("2025-08-12 17:00", tz="UTC")
    assert workout[workout].index.tolist() == [first, first + timedelta(minutes=1)]
    assert len(timeline.workouts) == 1
    assert len(timeline.between(date(2025, 8, 12), date(2025, 8, 12)).workouts) == 1
    assert timeline.between(date(2025, 8, 13), date(2025, 8, 20)).workouts.empty

    assert not build(tables | {"SPORT": sport.iloc[:0]}).minutes["workout"].any()


@pytest.mark.parametrize("first_day", [date(2025, 10, 20), date(2025, 8, 20)])
def test_steps_are_placed_at_the_right_moment(first_day: date) -> None:
    """The first person meets the autumn clock change, the second a trip."""
    trip = Trip(date(2025, 9, 3), date(2025, 9, 12), "America/New_York")
    export = make_export(Person(first_day=first_day, days=35, trip=trip))
    tables = read(export)
    timeline = build(tables)
    steps = timeline.minutes["steps"]

    walked = timeline.minutes[steps > 0]
    assert (walked["state"] != "asleep").all()
    # Only the steps of the hours in which the clock changed at an unknown moment are left out
    assert 0.95 < steps.sum() / tables["ACTIVITY_MINUTE"]["steps"].sum() <= 1
    assert timeline.minutes.loc[steps.isna(), "utc_offset"].isna().all()


def test_an_export_without_steps_has_none(tables: dict[str, pd.DataFrame]) -> None:
    empty = tables["ACTIVITY_MINUTE"].iloc[:0]
    assert build(tables | {"ACTIVITY_MINUTE": empty}).minutes["steps"].isna().all()
