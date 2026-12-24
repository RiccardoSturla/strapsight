"""Active minutes per week, next to the recommendation of the World Health Organization.

Sources: Tudor-Locke et al. (2018), British Journal of Sports Medicine,
doi:10.1136/bjsports-2017-097628, for the pace of a brisk walk; Bull et al. (2020), British
Journal of Sports Medicine, doi:10.1136/bjsports-2020-102955, for the 150 to 300 minutes.
"""

from dataclasses import dataclass

import numpy as np
import pandas as pd

from strapsight.result import NotCalculable
from strapsight.timeline import Timeline

BRISK_STEPS = 100
"""Steps in a minute from which walking counts as moderate activity."""
RECOMMENDED = (150, 300)
WEEK = 7
MIN_KNOWN_SHARE = 0.8
MIN_DAYS = 5
"""Days with enough data that a week needs. The others count for what was recorded."""


@dataclass(frozen=True)
class ActiveWeek:
    """Minutes of a workout or of brisk walking over the last 7 days."""

    value: float
    workout: float
    """The part inside a recorded workout. The rest is brisk walking."""
    usual: float
    """Median of all weeks."""
    reached: int
    """Weeks with at least the recommended minutes, among `known_weeks`."""
    known_weeks: int
    weeks: pd.Series[float]
    """Minutes in each period of 7 days, by its last date. Missing with too few complete days.

    The periods are counted back from the last day.
    """


def active_week(timeline: Timeline) -> ActiveWeek | NotCalculable:
    """Count the minutes at 100 steps or more, and those of workouts, trips included."""
    minutes = timeline.minutes
    if minutes["steps"].isna().all():
        return NotCalculable("no steps in the export")
    index = pd.DatetimeIndex(minutes.index)
    offset = pd.to_timedelta(minutes["utc_offset"].ffill().bfill(), unit="min")
    day = (index.tz_localize(None) + pd.TimedeltaIndex(offset)).normalize()
    workout = minutes["workout"].astype("float64")
    active = np.maximum(workout, (minutes["steps"] >= BRISK_STEPS).astype("float64"))
    known = (minutes["state"] != "unknown").astype("float64")
    table = pd.DataFrame({"active": active, "workout": workout, "known": known})
    daily = table.groupby(day).sum().reindex(pd.date_range(day[0], day[-1]), fill_value=0)
    daily["known"] = daily["known"] >= MIN_KNOWN_SHARE * 24 * 60

    weekly = daily.rolling(WEEK).sum().iloc[::-WEEK].iloc[::-1]
    enough = weekly["known"] >= MIN_DAYS
    weeks = weekly["active"].where(enough)
    if not enough.iloc[-1]:
        found = int(daily["known"].iloc[-WEEK:].sum())
        return NotCalculable(f"{found} of {MIN_DAYS} complete days in the last week needed")
    return ActiveWeek(
        value=float(weekly["active"].iloc[-1]),
        workout=float(weekly["workout"].iloc[-1]),
        usual=float(weeks.median()),
        reached=int((weeks >= RECOMMENDED[0]).sum()),
        known_weeks=int(enough.sum()),
        weeks=weeks,
    )
