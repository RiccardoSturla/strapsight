"""Each night from the inside: heart rate and stages, next to the usual range of the same person.

There is no comparison with other people, and no score. The ranges are plain percentiles.
"""

from dataclasses import dataclass
from itertools import pairwise

import numpy as np
import pandas as pd

from strapsight.result import NotCalculable
from strapsight.timeline import Timeline

BIN_MINUTES = 10
MIN_NIGHTS = 14
USUAL = (0.1, 0.9)
"""The usual range holds the middle 8 nights out of 10."""


@dataclass(frozen=True)
class UsualHeartRate:
    """The range of heart rate in most nights at home, in beats per minute."""

    low: float
    middle: float
    high: float
    nights: int
    curve: pd.DataFrame
    """The same range by time since falling asleep, in bins of 10 minutes: `low` and `high`.

    It ends where fewer than 14 nights are long enough.
    """


@dataclass(frozen=True)
class NightDetails:
    """What happened during every night."""

    summary: pd.DataFrame
    """One row per night, by date of waking up.

    - `heart_rate`: mean while asleep, missing if half of the night has no record.
    - `lowest`: the lowest mean of 10 minutes, and `lowest_hour` its time since falling asleep.
    """

    curves: pd.DataFrame
    """One row per night and one column per bin of 10 minutes: mean heart rate, asleep or not."""
    stages: list[list[tuple[str, int]]]
    """For each night, the stages in order with their minutes. An empty name is a gap."""
    usual: UsualHeartRate | NotCalculable


def night_details(timeline: Timeline) -> NightDetails:
    """Cut the timeline into nights and find the usual range of the ones at home."""
    minutes, nights = timeline.minutes, timeline.nights
    index = pd.DatetimeIndex(minutes.index)
    rate = minutes["heart_rate"].to_numpy(dtype="float64")
    asleep = (minutes["state"] == "asleep").to_numpy()
    stage = minutes["stage"].astype("object").fillna("").to_numpy()

    summary, curves, stages = [], [], []
    starts, ends = index.searchsorted(nights["start"]), index.searchsorted(nights["end"])
    for start, end in zip(starts, ends, strict=True):
        night = pd.Series(rate[start:end])
        curve = night.groupby(np.arange(end - start) // BIN_MINUTES).mean()
        while_asleep = night[asleep[start:end]]
        enough = night.count() * timeline.recording_interval >= (end - start) / 2
        known = enough and while_asleep.notna().any()
        lowest = int(np.nanargmin(curve)) if known else None
        summary.append(
            {
                "heart_rate": while_asleep.mean() if known else np.nan,
                "lowest": curve.min() if known else np.nan,
                "lowest_hour": np.nan if lowest is None else (lowest + 0.5) * BIN_MINUTES / 60,
            }
        )
        curves.append(curve)
        stages.append(_runs(stage[start:end]))

    table = pd.DataFrame(curves).set_axis(nights.index).sort_index(axis=1)
    values = pd.DataFrame(summary, index=nights.index)
    home = ~nights["away"] & values["heart_rate"].notna()
    return NightDetails(values, table, stages, _usual(values[home], table[home]))


def _runs(stage: np.ndarray) -> list[tuple[str, int]]:
    """Join consecutive minutes with the same stage."""
    edges = np.flatnonzero(stage[1:] != stage[:-1]) + 1
    bounds = [0, *edges.tolist(), len(stage)]
    return [(str(stage[first]), last - first) for first, last in pairwise(bounds)]


def _usual(summary: pd.DataFrame, curves: pd.DataFrame) -> UsualHeartRate | NotCalculable:
    if len(summary) < MIN_NIGHTS:
        return NotCalculable(f"{len(summary)} of {MIN_NIGHTS} nights with heart rate needed")
    low, middle, high = summary["heart_rate"].quantile([USUAL[0], 0.5, USUAL[1]])
    known = curves.loc[:, curves.count() >= MIN_NIGHTS]
    edges = known.quantile(list(USUAL)).T.set_axis(["low", "high"], axis=1)
    return UsualHeartRate(float(low), float(middle), float(high), len(summary), edges)
