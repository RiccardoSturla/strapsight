"""One consistent timeline: nights, time zones and the state of every minute."""

from collections.abc import Iterator
from dataclasses import dataclass, field, replace
from datetime import date
from itertools import pairwise
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
from numpy.typing import NDArray

from strapsight.ingest.dates import DateShift, find_date_shift, nights_with_sleep
from strapsight.ingest.labels import SLEEP_COLUMNS, find_episodes, parse_labels, parse_sleep_minutes
from strapsight.result import NotCalculable

MINUTE = pd.Timedelta(minutes=1)
MIN_NIGHT_MINUTES = 180
MIN_WORN_SHARE = 0.5
"""Sleep with heart rate for less than this share was recorded while the strap was off."""
MAX_RECORDING_INTERVAL = 30
"""Heart rate can be recorded less than once a minute. Beyond this, wear is not inferred."""
OFFSET_STEP_MINUTES = 15
"""All time zones in use are a multiple of 15 minutes from UTC."""
OFFSET_TOLERANCE_MINUTES = 2
OFFSET_RANGE_MINUTES = (-12 * 60, 14 * 60)
EDGE = pd.Timedelta(days=366)
"""Longer than any gap between the first or last night and the end of the recording."""


@dataclass(frozen=True)
class Timeline:
    """The cleaned data that all metrics start from."""

    minutes: pd.DataFrame
    """One row per UTC minute.

    - `state`: "asleep", "awake" or "unknown". Unknown never means awake.
    - `stage`: "LIGHT", "DEEP", "REM" or "WAKE" as estimated by the strap, missing otherwise.
    - `heart_rate`: missing when nothing was recorded, or its exact time is not known.
    - `steps`: zero when nothing was recorded. Missing if its exact time is not known, or if the
      export has no steps at all.
    - `utc_offset`: minutes to add for local time, missing while the time zone is not known.
    - `workout`: whether a workout was recorded.
    """

    nights: pd.DataFrame
    """One row per night, indexed by the local date of waking up.

    - `start`, `end`: UTC, end exclusive.
    - `utc_offset`: in minutes, constant during the night.
    - `one_sided`: only one end of the night gave a plausible offset.
    - `from_home`: minutes ahead of the time at home, negative if behind.
    - `away`: whether that differs from zero.
    """

    date_shift: DateShift
    unplaced_nights: int
    """Nights left out because their time zone could not be determined."""
    recording_interval: int
    """Usual minutes between two heart rate records."""
    unworn_episodes: int
    """Sleep episodes left out because the strap was not worn, for example while charging."""
    workouts: pd.DataFrame = field(
        default_factory=lambda: pd.DataFrame(columns=["start", "end", "type"])
    )
    """One row per recorded workout, in order: `start` and `end` in UTC, and `type`.

    The type is a number. The export does not say which sport it is.
    """

    def away_minutes(self) -> pd.Series[bool]:
        """Return whether each minute belongs to a trip, travel included.

        A trip lasts from the end of the last night at home to the start of the next one.
        """
        away = pd.Series(False, index=self.minutes.index)
        trips = self.nights["away"].ne(self.nights["away"].shift()).cumsum()
        previous_end = self.nights["end"].shift()
        next_start = self.nights["start"].shift(-1)
        for _, trip in self.nights[self.nights["away"]].groupby(trips):
            start, end = previous_end[trip.index[0]], next_start[trip.index[-1]]
            during = np.full(len(away), True)
            if pd.notna(start):
                during &= away.index >= start
            if pd.notna(end):
                during &= away.index < end
            away[during] = True
        return away

    def between(self, first_day: date, last_day: date) -> Timeline:
        """Return only the local dates from the first to the last one, both included.

        A night belongs to the date of waking up, so it is kept or left out as a whole.
        """
        nights = self.nights[pd.Timestamp(first_day) : pd.Timestamp(last_day)]
        next_nights = self.nights[pd.Timestamp(last_day) + pd.Timedelta(days=1) :]
        index = pd.DatetimeIndex(self.minutes.index)
        offset = pd.to_timedelta(self.minutes["utc_offset"].ffill().bfill(), unit="min")
        day = (index.tz_localize(None) + pd.TimedeltaIndex(offset)).normalize()
        kept = (day >= pd.Timestamp(first_day)) & (day <= pd.Timestamp(last_day))
        if not nights.empty:
            kept |= (index >= nights["start"].iloc[0]) & (index < nights["end"].iloc[0])
        if not next_nights.empty:
            kept &= index < next_nights["start"].iloc[0]
        workouts = self.workouts.iloc[:0]
        if kept.any() and not self.workouts.empty:
            first, last = index[kept][0], index[kept][-1]
            start = self.workouts["start"]
            workouts = self.workouts[(start >= first) & (start < last + MINUTE)]
        return replace(self, minutes=self.minutes[kept], nights=nights, workouts=workouts)


@dataclass(frozen=True)
class _Stay:
    """A period with one UTC offset, in UTC with the end excluded."""

    start: pd.Timestamp
    end: pd.Timestamp
    offset: pd.Timedelta


@dataclass(frozen=True)
class _Records:
    """What the strap recorded, by local time label."""

    stage: pd.Series[str]
    heart_rate: pd.Series[float]
    steps: pd.Series[float]
    worn: pd.DatetimeIndex
    """Minutes covered by a heart rate record, given the recording interval."""


def build_timeline(
    tables: dict[str, pd.DataFrame], home_zone: ZoneInfo
) -> Timeline | NotCalculable:
    """Correct the dates, work out the time zones and give every minute a state."""
    shift = find_date_shift(tables)
    if isinstance(shift, NotCalculable):
        return shift

    sleep = parse_sleep_minutes(tables["SLEEP_MINUTE"])
    sleep["label"] -= pd.Timedelta(days=shift.days)
    table = tables["HEARTRATE_AUTO"]
    all_heart_rate = _by_label(table, "heartRate")
    interval = _recording_interval(all_heart_rate)
    sleep, unworn = _drop_unworn_sleep(sleep, _covered(all_heart_rate, interval))
    nights, unplaced = _find_nights(sleep, tables["SLEEP"], home_zone)
    if nights.empty:
        return NotCalculable("no night has a recognisable time zone")

    clock_change = table["date"].isin(table.loc[table["time"] >= "24", "date"])
    heart_rate = _by_label(table[~clock_change], "heartRate")
    steps = tables["ACTIVITY_MINUTE"]
    steps_clock_change = steps["date"].isin(table.loc[clock_change, "date"])
    records = _Records(
        stage=sleep.drop_duplicates("label").set_index("label")["stage"],
        heart_rate=heart_rate,
        steps=_by_label(steps[~steps_clock_change], "steps"),
        worn=_covered(heart_rate, interval),
    )
    minutes = _combine(records, _find_stays(nights))
    _add_clock_change_days(minutes, table[clock_change], nights, interval)
    _add_clock_change_steps(minutes, steps[steps_clock_change], nights)
    index = pd.DatetimeIndex(minutes.index)
    workouts = _find_workouts(tables["SPORT"], index)
    minutes["workout"] = during(workouts, index)
    return Timeline(minutes, nights, shift, unplaced, interval, unworn, workouts)


def _find_workouts(sport: pd.DataFrame, index: pd.DatetimeIndex) -> pd.DataFrame:
    """Return the workouts inside the recording. Their start is in UTC."""
    start = pd.to_datetime(sport["startTime"], utc=True)
    end = start + pd.to_timedelta(sport["sportTime(s)"], unit="s")
    workouts = pd.DataFrame({"start": start, "end": end, "type": sport["type"]})
    inside = (end > index[0]) & (start < index[-1] + MINUTE)
    return workouts[inside].sort_values("start", ignore_index=True)


def during(periods: pd.DataFrame, index: pd.DatetimeIndex) -> NDArray[np.bool_]:
    """Return whether each minute is between the `start` and the `end` of a period."""
    inside = np.zeros(len(index), dtype=bool)
    if periods.empty:
        return inside
    first = index.searchsorted(periods["start"].dt.floor("min"))
    last = index.searchsorted(periods["end"])
    for begin, stop in zip(first, last, strict=True):
        inside[begin:stop] = True
    return inside


def _drop_unworn_sleep(
    sleep_minutes: pd.DataFrame, worn: pd.DatetimeIndex
) -> tuple[pd.DataFrame, int]:
    """Drop sleep episodes without heart rate and count them.

    A strap lying still on its charger can be mistaken for a sleeping person. If the export has
    no heart rate at all, this cannot be checked and every episode is kept.
    """
    if worn.empty:
        return sleep_minutes, 0
    has_rate = sleep_minutes["label"].isin(worn)
    kept = pd.Series(True, index=sleep_minutes.index)
    episodes = find_episodes(sleep_minutes)
    unworn = 0
    for start, end in zip(episodes["start"], episodes["end"], strict=True):
        inside = (sleep_minutes["label"] >= start) & (sleep_minutes["label"] < end)
        if has_rate[inside].mean() < MIN_WORN_SHARE:
            kept[inside] = False
            unworn += 1
    return sleep_minutes[kept], unworn


def _find_nights(
    sleep_minutes: pd.DataFrame, sleep: pd.DataFrame, home_zone: ZoneInfo
) -> tuple[pd.DataFrame, int]:
    """Pair the longest episode of each date with SLEEP, whose times are in UTC."""
    episodes = find_episodes(sleep_minutes)
    episodes = episodes[episodes["length"] >= MIN_NIGHT_MINUTES]
    episodes["date"] = (episodes["end"] - MINUTE).dt.normalize()
    longest = episodes.sort_values("length").drop_duplicates("date", keep="last")

    utc = nights_with_sleep(sleep)
    utc = pd.DataFrame(
        {
            "date": pd.to_datetime(utc["date"]),
            "utc_start": pd.to_datetime(utc["start"], utc=True).dt.tz_localize(None),
            "utc_end": pd.to_datetime(utc["stop"], utc=True).dt.tz_localize(None),
        }
    )
    nights = longest.merge(utc, on="date", how="left").set_index("date").sort_index()
    at_start = _plausible_offset(nights["start"] - nights["utc_start"])
    at_end = _plausible_offset(nights["end"] - nights["utc_end"])
    offset = at_start.fillna(at_end).where(at_start.isna() | at_end.isna() | (at_start == at_end))

    placed = offset.notna()
    nights = nights[placed]
    minutes = offset[placed].astype("int64")
    to_utc = pd.to_timedelta(minutes, unit="min")
    start = (nights["start"] - to_utc).dt.tz_localize("UTC")
    home_offset = (
        start.dt.tz_convert(home_zone).dt.tz_localize(None) - start.dt.tz_localize(None)
    ) // MINUTE
    result = pd.DataFrame(
        {
            "start": start,
            "end": (nights["end"] - to_utc).dt.tz_localize("UTC"),
            "utc_offset": minutes,
            "one_sided": at_start[placed].isna() | at_end[placed].isna(),
            "from_home": minutes - home_offset,
            "away": minutes != home_offset,
        }
    )
    return result, int((~placed).sum())


def _plausible_offset(difference: pd.Series[pd.Timedelta]) -> pd.Series[float]:
    """Round to a possible UTC offset in minutes, or missing if nothing is close enough."""
    minutes = difference / MINUTE
    rounded = (minutes / OFFSET_STEP_MINUTES).round() * OFFSET_STEP_MINUTES
    close = (minutes - rounded).abs() <= OFFSET_TOLERANCE_MINUTES
    return rounded.where(close & rounded.between(*OFFSET_RANGE_MINUTES))


def _find_stays(nights: pd.DataFrame) -> list[_Stay]:
    """Merge consecutive nights with the same offset into stays.

    The time between two stays belongs to neither: the clock changed at an unknown moment.
    The first and last stay extend to the ends of the recording.
    """
    changes = (nights["utc_offset"].diff().fillna(0) != 0).cumsum()
    stays = [
        _Stay(
            group["start"].min(),
            group["end"].max(),
            pd.Timedelta(minutes=group["utc_offset"].iloc[0]),
        )
        for _, group in nights.groupby(changes)
    ]
    stays[0] = replace(stays[0], start=stays[0].start - EDGE)
    stays[-1] = replace(stays[-1], end=stays[-1].end + EDGE)
    return stays


def _by_label(table: pd.DataFrame, column: str) -> pd.Series[float]:
    """Return one column indexed by local time label."""
    values = pd.Series(
        table[column].to_numpy(dtype="float64"), index=pd.DatetimeIndex(parse_labels(table))
    )
    return values[~values.index.duplicated()].sort_index()


def _recording_interval(heart_rate: pd.Series[float]) -> int:
    """Return the usual minutes between two heart rate records."""
    if len(heart_rate) < 2:
        return 1
    usual = heart_rate.index.to_series().diff().median() / MINUTE
    return int(min(max(usual, 1), MAX_RECORDING_INTERVAL))


def _covered(heart_rate: pd.Series[float], interval: int) -> pd.DatetimeIndex:
    """Return the minutes from each record up to the next expected one."""
    records = pd.DatetimeIndex(heart_rate.index)
    covered = records
    for minute in range(1, interval):
        covered = covered.union(records + minute * MINUTE)
    return covered


def _combine(records: _Records, stays: list[_Stay]) -> pd.DataFrame:
    """Return every minute between the first and last record, with its state."""
    labels = pd.DatetimeIndex(records.stage.index).union(records.worn)
    index = pd.date_range(
        labels.min() - stays[0].offset,
        labels.max() - stays[-1].offset,
        freq="min",
        tz="UTC",
        name="utc",
    )
    states = pd.CategoricalDtype(["asleep", "awake", "unknown"])
    stages = pd.CategoricalDtype(list(SLEEP_COLUMNS))
    minutes = pd.DataFrame(
        {
            "state": pd.Series("unknown", index=index, dtype=states),
            "stage": pd.Series(index=index, dtype=stages),
            "heart_rate": np.nan,
            "steps": np.nan,
            "utc_offset": np.nan,
        }
    )
    for stay in stays:
        inside = index[(index >= stay.start) & (index < stay.end)]
        minutes.loc[inside, "state"] = _read_states(inside, records, stay.offset)
        labels = inside.tz_localize(None) + stay.offset
        minutes.loc[inside, "stage"] = records.stage.reindex(labels).to_numpy()
        minutes.loc[inside, "heart_rate"] = records.heart_rate.reindex(labels).to_numpy()
        if not records.steps.empty:
            minutes.loc[inside, "steps"] = records.steps.reindex(labels, fill_value=0.0).to_numpy()
        minutes.loc[inside, "utc_offset"] = stay.offset / MINUTE
    for before, after in pairwise(stays):
        between = index[(index >= before.end) & (index < after.start)]
        minutes.loc[between, "state"] = _agreed_states(between, records, before, after)
    return minutes


def _read_states(
    index: pd.DatetimeIndex, records: _Records, offset: pd.Timedelta
) -> NDArray[np.str_]:
    """Return the state of UTC minutes, if local time had this offset."""
    labels = index.tz_localize(None) + offset
    stage = records.stage.reindex(labels)
    asleep = (stage.notna() & (stage != "WAKE")).to_numpy()
    awake = (stage == "WAKE").to_numpy() | labels.isin(records.worn)
    return np.select([asleep, awake], ["asleep", "awake"], "unknown")


def _agreed_states(
    index: pd.DatetimeIndex, records: _Records, before: _Stay, after: _Stay
) -> NDArray[np.str_]:
    """Return the state of minutes while the clock changed at an unknown moment.

    Each minute is read with every offset from the old to the new one, so that stopovers are
    covered too. It has a state only if all readings give the same one.
    """
    low, high = sorted((before.offset, after.offset))
    offsets = [*pd.timedelta_range(low, high, freq="h"), high]
    readings = np.array([_read_states(index, records, offset) for offset in offsets])
    return np.where((readings == readings[0]).all(axis=0), readings[0], "unknown")


def _add_clock_change_days(
    minutes: pd.DataFrame, table: pd.DataFrame, nights: pd.DataFrame, interval: int
) -> None:
    """Place the heart rate of days with 24:xx labels, changing `minutes`.

    When clocks go back, heart rate counts the minutes from midnight. The offset at midnight,
    which is the one of the night before, therefore holds for the whole day.
    """
    for rate in _place_by_day(table, "heartRate", nights):
        covered = _covered(rate, interval)
        covered = covered[covered.isin(minutes.index)]
        unknown = covered[(minutes.loc[covered, "state"] == "unknown").to_numpy()]
        minutes.loc[unknown, "state"] = "awake"
        rate = rate[rate.index.isin(minutes.index)]
        minutes.loc[rate.index, "heart_rate"] = rate


def _add_clock_change_steps(
    minutes: pd.DataFrame, table: pd.DataFrame, nights: pd.DataFrame
) -> None:
    """Place the steps of days with 24:xx labels, which follow the same rule."""
    for steps in _place_by_day(table, "steps", nights):
        placed = steps[steps.index.isin(minutes.index)]
        minutes.loc[placed.index, "steps"] = placed


def _place_by_day(
    table: pd.DataFrame, column: str, nights: pd.DataFrame
) -> Iterator[pd.Series[float]]:
    """Move each day to UTC with the offset of the night before. Without one, it is left out."""
    for day, rows in table.groupby("date"):
        earlier = nights.loc[: pd.Timestamp(str(day)), "utc_offset"]
        if earlier.empty:
            continue
        values = _by_label(rows, column)
        offset = pd.Timedelta(minutes=int(earlier.iloc[-1]))
        values.index = pd.DatetimeIndex(values.index).tz_localize("UTC") - offset
        yield values
