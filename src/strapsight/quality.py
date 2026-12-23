"""What the export covers, what is missing, and why."""

from dataclasses import dataclass
from datetime import date

import pandas as pd

from strapsight.ingest.dates import DateShift
from strapsight.timeline import Timeline

MIN_KNOWN_SHARE = 0.8
"""Days below this share of known minutes are reported as incomplete."""


@dataclass(frozen=True)
class ZonePeriod:
    """Consecutive nights with the same time difference from home.

    A clock change at home is not a new period: only a trip is.
    """

    first_night: date
    last_night: date
    nights: int
    from_home: int
    """Minutes ahead of the time at home, negative if behind."""
    away: bool


@dataclass(frozen=True)
class QualityReport:
    """A summary of the data that metrics can rely on."""

    days: pd.DataFrame
    """One row per local date.

    - `known`: share of minutes that are asleep or awake, and not unknown.
    - `night`: whether a night ending on this date was recorded.
    - `away`: whether that night was in another time zone.
    - `problem`: why the day is incomplete, or an empty text.
    """

    zones: list[ZonePeriod]
    date_shift: DateShift
    recording_interval: int
    """Usual minutes between two heart rate records."""
    one_sided_nights: int
    unplaced_nights: int
    unworn_episodes: int
    """Sleep recorded while the strap was not worn, and left out."""


def assess_quality(timeline: Timeline) -> QualityReport:
    """Summarise coverage per day and explain the incomplete days."""
    minutes, nights = timeline.minutes, timeline.nights
    # Minutes with an unknown zone need a date too: the previous zone is close enough for that.
    offset = minutes["utc_offset"].ffill().bfill()
    local = pd.DatetimeIndex(minutes.index).tz_localize(None) + pd.to_timedelta(offset, unit="min")
    by_day = pd.DataFrame(
        {
            "known": (minutes["state"] != "unknown").to_numpy(),
            "zone_unknown": minutes["utc_offset"].isna().to_numpy(),
        }
    ).groupby(pd.DatetimeIndex(local).normalize().rename("date"))
    share = by_day.mean()

    days = share[["known"]].copy()
    days["night"] = days.index.isin(nights.index)
    days["away"] = nights["away"].reindex(days.index, fill_value=False)
    days["problem"] = ""
    incomplete = days["known"] < MIN_KNOWN_SHARE
    zone_changed = share["zone_unknown"] > 1 - MIN_KNOWN_SHARE
    days.loc[incomplete, "problem"] = "strap charging or not worn"
    days.loc[incomplete & zone_changed, "problem"] = "time zone or clock changed"

    return QualityReport(
        days=days,
        zones=_zone_periods(nights),
        date_shift=timeline.date_shift,
        recording_interval=timeline.recording_interval,
        one_sided_nights=int(nights["one_sided"].sum()),
        unplaced_nights=timeline.unplaced_nights,
        unworn_episodes=timeline.unworn_episodes,
    )


def _zone_periods(nights: pd.DataFrame) -> list[ZonePeriod]:
    changed = nights["from_home"].diff().fillna(0).ne(0)
    return [
        ZonePeriod(
            first_night=group.index[0].date(),
            last_night=group.index[-1].date(),
            nights=len(group),
            from_home=int(group["from_home"].iloc[0]),
            away=bool(group["away"].iloc[0]),
        )
        for _, group in nights.groupby(changed.cumsum())
    ]
