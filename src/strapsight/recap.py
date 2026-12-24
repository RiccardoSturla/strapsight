"""Counts and records of the whole recording. Nothing here is estimated."""

from dataclasses import dataclass
from datetime import date

import pandas as pd

from strapsight.timeline import Timeline


@dataclass(frozen=True)
class Recap:
    """What the strap counted, trips included, and the nights that stand out."""

    days: int
    """From the first to the last night, both included."""
    heart_beats: int | None
    """Beats while the strap recorded heart rate. The real number is higher."""
    recorded_hours: float
    """How long the strap recorded heart rate."""
    steps: int | None
    workouts: int
    workout_hours: float
    longest_workout: float
    """In hours. Zero without workouts."""
    longest_night: date
    latest_night: date | None
    """The night at home that began latest, by date of waking up."""
    earliest_morning: date | None
    """The night at home that ended earliest."""


def make_recap(timeline: Timeline) -> Recap:
    """Count beats and steps, and find the nights that stand out."""
    minutes, nights = timeline.minutes, timeline.nights
    # Each record stands for the time to the next one
    rate = minutes["heart_rate"].dropna()
    steps = minutes["steps"].dropna()
    offset = pd.to_timedelta(nights["utc_offset"], unit="min")
    midnight = pd.DatetimeIndex(nights.index).to_series()
    start = nights["start"].dt.tz_localize(None) + offset - midnight
    end = nights["end"].dt.tz_localize(None) + offset - midnight
    home = ~nights["away"]
    workouts = timeline.workouts
    hours = [length / pd.Timedelta(hours=1) for length in workouts["end"] - workouts["start"]]
    return Recap(
        days=(nights.index[-1] - nights.index[0]).days + 1,
        heart_beats=int(rate.sum() * timeline.recording_interval) if len(rate) else None,
        recorded_hours=len(rate) * timeline.recording_interval / 60,
        steps=int(steps.sum()) if len(steps) else None,
        workouts=len(hours),
        workout_hours=sum(hours),
        longest_workout=max(hours, default=0.0),
        longest_night=_date((nights["end"] - nights["start"]).idxmax()),
        latest_night=_date(start[home].idxmax()) if home.any() else None,
        earliest_morning=_date(end[home].idxmin()) if home.any() else None,
    )


def _date(label: object) -> date:
    return pd.Timestamp(str(label)).date()
