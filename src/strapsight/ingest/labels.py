"""Local time labels, and the sleep episodes they form."""

import pandas as pd

from strapsight.ingest.export import ExportError

MAX_GAP = pd.Timedelta(minutes=30)
"""Sleep minutes separated by a longer gap belong to different episodes."""

SLEEP_COLUMNS = {
    "LIGHT": "shallowSleepTime",
    "DEEP": "deepSleepTime",
    "REM": "REMTime",
    "WAKE": "wakeTime",
}
"""Stages in SLEEP_MINUTE, and the columns of SLEEP with their totals."""


def parse_labels(table: pd.DataFrame) -> pd.Series[pd.Timestamp]:
    """Return local times without a zone. A label such as 24:10 falls on the next day."""
    if table.empty:
        return pd.Series(dtype="datetime64[us]")
    try:
        # Years of minutes repeat a few hundred dates and times, so each is parsed only once
        day_codes, days = pd.factorize(table["date"], use_na_sentinel=False)
        time_codes, times = pd.factorize(table["time"], use_na_sentinel=False)
        clock = pd.Series(times).str.split(":", expand=True).astype("int64")
        dates = pd.to_datetime(pd.Series(days), format="%Y-%m-%d")
        minutes = pd.to_timedelta(clock[0] * 60 + clock[1], unit="min")
        labels = dates.to_numpy()[day_codes] + minutes.to_numpy()[time_codes]
        return pd.Series(labels, index=table.index)
    except ValueError, KeyError:
        raise ExportError("The export contains dates or times in an unknown format.") from None


def parse_sleep_minutes(table: pd.DataFrame) -> pd.DataFrame:
    """Return the `label` and `stage` of each row of SLEEP_MINUTE.

    An unknown stage is an error: treating it as sleep or as wake would be a guess.
    """
    if not set(table["stage"].dropna().unique()) <= set(SLEEP_COLUMNS):
        raise ExportError("The SLEEP_MINUTE file contains sleep stages that are not known.")
    return pd.DataFrame({"label": parse_labels(table), "stage": table["stage"].astype("str")})


def find_episodes(sleep_minutes: pd.DataFrame) -> pd.DataFrame:
    """Group sleep minutes into episodes.

    Args:
        sleep_minutes: Columns `label` (local time) and `stage`, one row per minute.

    Returns:
        One row per episode: `start`, `end` (exclusive), `length` in minutes with a record, and
        the minutes in each stage.
    """
    minutes = sleep_minutes.sort_values("label")
    episode = (minutes["label"].diff() > MAX_GAP).cumsum().rename("episode")
    labels = minutes.groupby(episode)["label"]
    stages = pd.crosstab(episode, minutes["stage"]).reindex(columns=list(SLEEP_COLUMNS))
    return pd.DataFrame(
        {
            "start": labels.min(),
            "end": labels.max() + pd.Timedelta(minutes=1),
            "length": labels.size(),
        }
    ).join(stages.fillna(0).astype("int64"))
