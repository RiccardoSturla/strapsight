"""Local time labels as they appear in the heart rate and step files of an export."""

from datetime import UTC, date, datetime, time, timedelta

import pandas as pd

from strapsight.synthetic.person import TRAVEL_TIME, Person

SPRING_SYNC_HOUR = 11


def local_labels(person: Person) -> pd.DataFrame:
    """Return the `date` and `time` text of every recorded minute, indexed by UTC minute.

    The labels copy what a real export shows around clock changes:

    - when clocks go back, minutes are counted from midnight, so the day ends with 24:00-24:59;
    - when clocks go forward, the old time is kept until the morning, then an hour is skipped.

    When the person travels west the local clock repeats some hours. An export holds one row per
    label, so the later minute wins.
    """
    end = _midnight(person, person.first_day + timedelta(days=person.days))
    parts = []
    moment = _midnight(person, person.first_day)
    while moment < end:
        parts.append(_labels_until_next_change(person, moment, end))
        moment = parts[-1].index[-1] + timedelta(minutes=1)
    labels = pd.concat(parts)
    return labels[~labels.duplicated(keep="last")]


def _labels_until_next_change(person: Person, moment: datetime, end: datetime) -> pd.DataFrame:
    """Label the minutes up to the next local midnight, change of zone, or end of recording."""
    zone = person.zone_at(moment)
    day = moment.astimezone(zone).date()
    midnight = datetime.combine(day, time(), zone)
    next_midnight = datetime.combine(day + timedelta(days=1), time(), zone)

    stop = min(next_midnight.astimezone(UTC), end)
    for travel_day in (moment.date(), stop.date()):
        travel = datetime.combine(travel_day, TRAVEL_TIME)
        if moment < travel < stop and person.zone_at(travel) != zone:
            stop = travel

    index = pd.date_range(moment, stop, freq="min", inclusive="left")
    minutes = ((index - midnight.astimezone(UTC)) // pd.Timedelta(minutes=1)).to_numpy().copy()
    shift = _offset_minutes(next_midnight) - _offset_minutes(midnight)
    if shift > 0:
        minutes[minutes >= SPRING_SYNC_HOUR * 60] += shift

    times = [f"{minute // 60:02d}:{minute % 60:02d}" for minute in minutes]
    return pd.DataFrame({"date": day.isoformat(), "time": times}, index=index)


def _midnight(person: Person, day: date) -> datetime:
    zone = person.zone_at(datetime.combine(day, time(), UTC))
    return datetime.combine(day, time(), zone).astimezone(UTC)


def _offset_minutes(moment: datetime) -> int:
    offset = moment.utcoffset()
    assert offset is not None  # always built with a zone
    return int(offset.total_seconds() // 60)
