"""Write a synthetic export with the same layout and defects as a real one."""

import json
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from io import StringIO
from itertools import accumulate
from pathlib import Path
from typing import BinaryIO

import numpy as np
import pandas as pd
import pyzipper
from numpy.typing import NDArray

from strapsight.synthetic.clock import local_labels
from strapsight.synthetic.person import SATURDAY, Night, Person, make_nights

BYTE_ORDER_MARK = "\ufeff"
FILE_TIMESTAMP = "1700000000000"

# Files the analysis does not use. USER has an invented row, to test that it is never opened.
UNUSED_FILES = {
    "ACTIVITY": "date,steps,distance,runDistance,calories\n",
    "ACTIVITY_STAGE": "date,start,stop,distance,calories,steps\n",
    "BODY": "time,weight,height,bmi,fatRate,bodyWaterRate,boneMass,metabolism,muscleRate,"
    "visceralFat\n",
    "HEALTH_DATA": "date,time,arm,calf,chest,hip,thigh,waist\n",
    "HEARTRATE": "time,heartRate\n",
    "USER": "userId,gender,height,weight,nickName,avatar,birthday\n"
    "0000000000,0,170.0,70.0,Synthetic Person,,1990-01\n",
}

SLEEP_CYCLE_MINUTES = 90
WORKOUT_EVERY_DAYS = 3
WORKOUT_MINUTES = 45
WORKOUT_EXTRA_HEART_RATE = 45
TRAINING_CHANCE = (0.45, 0.2, 0.5, 0.15, 0.1, 0.6, 0.35)
"""How likely a varied workout is on each day from Monday to Sunday."""
PAUSE_DAYS = (165, 187)
"""Days without varied workouts, as after an injury."""
COMMUTE_EXTRA_HEART_RATE = 18
NAP_SHARE = 0.15
NAP_MINUTES = 40


@dataclass(frozen=True)
class SyntheticExport:
    """The files of an export, with the true values they were generated from."""

    person: Person
    nights: list[Night]
    files: dict[str, str]
    """Path inside the export, and text without the byte order mark."""

    def write_folder(self, folder: Path) -> None:
        """Write the export as an extracted folder."""
        for name, text in self.files.items():
            path = folder / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(BYTE_ORDER_MARK + text, encoding="utf-8", newline="")

    def write_zip(self, target: Path | BinaryIO, password: str | None = None) -> None:
        """Write the export as a ZIP file, encrypted as Zepp does if there is a password."""
        encryption = pyzipper.WZ_AES if password else None
        with pyzipper.AESZipFile(
            target, "w", pyzipper.ZIP_DEFLATED, encryption=encryption
        ) as archive:
            if password:
                archive.setpassword(password.encode())
            for name, text in self.files.items():
                archive.writestr(name, BYTE_ORDER_MARK + text)


def make_export(
    person: Person | None = None, seed: int = 0, sleep_minute_shift_days: int = 1
) -> SyntheticExport:
    """Generate an export. The same arguments always give the same files.

    Args:
        person: Parameters of the invented person.
        seed: Seed of the random generator.
        sleep_minute_shift_days: Days added to the dates of SLEEP_MINUTE. The real export
            examined so far has a shift of one day.
    """
    person = person or Person()
    rng = np.random.default_rng(seed)
    nights = make_nights(person, rng)
    minutes = _simulate_minutes(person, nights, rng)

    recorded = minutes[minutes["worn"]]
    on_schedule = recorded["time"].str[3:].astype(int) % person.heart_rate_interval == 0
    heart_rate = recorded.loc[on_schedule, ["date", "time", "heartRate"]]
    steps = recorded.loc[recorded["steps"] > 0, ["date", "time", "steps"]]
    tables = {
        "ACTIVITY_MINUTE": steps,
        "HEARTRATE_AUTO": heart_rate,
        "SLEEP": _sleep_table(person, nights, minutes),
        "SLEEP_MINUTE": _sleep_minute_table(recorded, heart_rate, sleep_minute_shift_days),
        "SPORT": _sport_table(minutes),
    }
    texts = UNUSED_FILES | {name: _to_csv(table) for name, table in tables.items()}
    files = {f"{name}/{name}_{FILE_TIMESTAMP}.csv": texts[name] for name in sorted(texts)}
    return SyntheticExport(person, nights, files)


def _simulate_minutes(
    person: Person, nights: list[Night], rng: np.random.Generator
) -> pd.DataFrame:
    """Return one row per minute label: what the person did and what the strap measured."""
    minutes = local_labels(person)
    label, labels = pd.factorize(minutes["time"])
    hour = np.array([int(text[:2]) + int(text[3:]) / 60 for text in labels])[label]
    day = pd.factorize(minutes["date"])[0]
    days = day.max() + 1

    # Arrays, because writing each night into a column checks the whole column every time
    index = pd.DatetimeIndex(minutes.index)
    stage = np.full(len(index), "", dtype=object)
    sleep_label = np.full(len(index), np.datetime64("NaT", "ns"))
    worn = np.ones(len(index), dtype=bool)
    for night in nights:
        asleep = index.slice_indexer(night.start, night.end - timedelta(minutes=1))
        if night.recorded:
            stage[asleep] = _night_stages(len(index[asleep]), rng)
            sleep_label[asleep] = _sleep_labels(person, index[asleep])
        else:
            worn[asleep] = False

    nap = (rng.random(days) < NAP_SHARE)[day] & (hour >= 14) & (hour < 14 + NAP_MINUTES / 60)
    nap &= stage == ""
    stage[nap] = "LIGHT"
    for nap_day in np.unique(day[nap]):
        napping = nap & (day == nap_day)
        sleep_label[napping] = _sleep_labels(person, index[napping])
    minutes["stage"], minutes["sleep_label"] = stage, sleep_label
    minutes["worn"], minutes["nap"] = worn, nap

    charging = rng.random(days) < person.evening_charge_share
    charge_start = rng.uniform(18, 20, days)
    charge_end = charge_start + rng.uniform(0.75, 2, days)
    minutes.loc[charging[day] & (hour >= charge_start[day]) & (hour < charge_end[day]), "worn"] = (
        False
    )

    kind, length, effort = _workout_plan(person, day)
    workout = (kind > 0) & (hour >= 16.5) & (hour < 16.5 + length / 60)
    minutes["workout"] = workout
    minutes["workout_type"] = kind
    rhythm = person.heart_rate_amplitude * np.cos(
        2 * np.pi * (hour - person.heart_rate_peak_hour) / 24
    )
    noise = _correlated_noise(len(minutes), person.heart_rate_noise_sd, rng)
    awake = (minutes["stage"] == "").to_numpy()
    workday = (pd.to_datetime(minutes["date"]).dt.day_of_week < SATURDAY).to_numpy()
    commute = np.zeros(len(minutes), dtype=bool)
    for start in person.commute_hours:
        commute |= awake & workday & (hour >= start) & (hour < start + 0.5)
    rate = person.heart_rate_mean + rhythm + noise
    rate += _follow(effort * workout, person.heart_rate_lag) + COMMUTE_EXTRA_HEART_RATE * commute
    rate += person.awake_heart_rate * awake
    for night in nights:
        rate[minutes.index.slice_indexer(night.start, night.end - timedelta(minutes=1))] += (
            _night_effects(person, night)
        )
    minutes["heartRate"] = np.clip(np.rint(rate), 35, 200).astype(int)

    out = rng.random(len(hour)) < person.walking_share
    walking = (minutes["stage"] == "") & (hour >= 7) & (hour < 23) & out
    steps = rng.integers(5, 110, len(hour))
    low, high = person.commute_steps
    steps = np.where(commute, low + (steps - 5) * (high - low) // 105, steps)
    minutes["steps"] = np.where(walking | workout | commute, steps, 0)
    return minutes


def _workout_plan(
    person: Person, day: NDArray[np.intp]
) -> tuple[NDArray[np.intp], NDArray[np.float64], NDArray[np.float64]]:
    """Return the type of the workout of each day, zero without one, its minutes and beats."""
    if not person.varied_workouts:
        full = np.ones(len(day))
        trains = (day % WORKOUT_EVERY_DAYS == 0).astype(np.intp)
        return trains, WORKOUT_MINUTES * full, WORKOUT_EXTRA_HEART_RATE * full
    # A fixed seed of its own: each day has the same plan every time, and nothing else changes
    rng = np.random.default_rng(3)
    chance, choice, spread = rng.random((3, person.days + 1))
    every = np.arange(person.days + 1)
    trains = chance < np.array(TRAINING_CHANCE)[(person.first_day.weekday() + every) % 7]
    trains &= (every < PAUSE_DAYS[0]) | (every >= PAUSE_DAYS[1])
    kind = np.where(trains, 1 + np.searchsorted([0.55, 0.85], choice), 0)
    length = np.array([0, 45, 30, 60])[kind] + 5 * np.floor(4 * spread)
    effort = np.array([0, 55, 70, 35])[kind] + 9 * np.sin(5.0 * every)
    # Strength training, running and walking, with the numbers of a real export
    return np.array([0, 52, 1, 6])[kind][day], length[day], effort[day]


def _follow(effort: NDArray[np.float64], lag: float) -> NDArray[np.float64]:
    """Return heart rate that rises and falls towards the effort, instead of jumping."""
    if lag == 0:
        return effort
    share = 1 - np.exp(-1 / lag)
    followed = np.empty(len(effort))
    value = 0.0
    for i, target in enumerate(effort):
        value += share * (target - value)
        followed[i] = value
    return followed


def _night_effects(person: Person, night: Night) -> float:
    """Return the beats that the day before and a late start add to a night."""
    day_before = (night.wake_date - person.first_day).days - 1
    trained = bool(_workout_plan(person, np.array([day_before]))[0][0] > 0)
    midnight = datetime.combine(night.wake_date, time(), person.zone_at(night.start))
    start = (night.start - midnight) / timedelta(hours=1)
    late = start - (person.midsleep_hour - person.sleep_hours / 2) >= 1
    return float(person.workout_effect * trained + person.late_effect * late)


def _sleep_labels(person: Person, index: pd.Index) -> pd.DatetimeIndex:
    """Return the local time of sleep minutes, keeping the UTC offset the episode began with.

    Unlike heart rate, SLEEP_MINUTE never has 24:xx labels and never changes offset mid-night.
    """
    moments = pd.DatetimeIndex(index)
    utc = moments.tz_localize(None)
    local = moments[:1].tz_convert(person.zone_at(moments[0].to_pydatetime())).tz_localize(None)
    return utc + (local[0] - utc[0])


def _night_stages(count: int, rng: np.random.Generator) -> NDArray[np.str_]:
    """Return a stage for each minute: a repeated cycle with two short awakenings."""
    position = np.arange(count) % SLEEP_CYCLE_MINUTES
    stages = np.select(
        [position < 45, position < 65, position < 75], ["LIGHT", "DEEP", "LIGHT"], "REM"
    )
    for start in rng.integers(30, count - 30, size=2):
        stages[start : start + rng.integers(1, 6)] = "WAKE"
    return stages


def _correlated_noise(count: int, sd: float, rng: np.random.Generator) -> NDArray[np.float64]:
    """Return noise where each minute resembles the previous one, as in real heart rate."""
    correlation = 0.9
    steps = rng.normal(0, sd * np.sqrt(1 - correlation**2), count)
    first = float(rng.normal(0, sd))
    noise = accumulate(steps.tolist(), lambda last, step: correlation * last + step, initial=first)
    return np.array(list(noise)[1:])


def _sleep_minute_table(
    recorded: pd.DataFrame, heart_rate: pd.DataFrame, shift_days: int
) -> pd.DataFrame:
    """Shift the dates, then look up `hr` at the shifted date: the order a real export implies."""
    asleep = recorded[recorded["stage"] != ""]
    labels = pd.to_datetime(asleep["sleep_label"]) + pd.Timedelta(days=shift_days)
    table = pd.DataFrame(
        {
            "date": labels.dt.strftime("%Y-%m-%d"),
            "time": labels.dt.strftime("%H:%M"),
            "stage": asleep["stage"],
        }
    )
    table = table.merge(heart_rate, on=["date", "time"], how="left")
    table["hr"] = table.pop("heartRate").astype("Int64")
    table["respiratory_rate"] = ""
    return table


def _sleep_table(person: Person, nights: list[Night], minutes: pd.DataFrame) -> pd.DataFrame:
    """Return one row per day, in UTC. A day without a recorded night has zero durations."""
    recorded = {night.wake_date: night for night in nights if night.recorded}
    nap_dates = set(minutes.loc[minutes["nap"] & minutes["worn"], "date"])
    rows = []
    for offset in range(person.days):
        day = person.first_day + timedelta(days=offset)
        night = recorded.get(day)
        totals: dict[str, int] = {}
        start = stop = f"{day} 00:00:00+0000"
        if night:
            stages = minutes.loc[night.start : night.end - timedelta(minutes=1), "stage"]
            totals = {str(stage): count for stage, count in stages.value_counts().items()}
            start = f"{night.start:%Y-%m-%d %H:%M:%S%z}"
            stop = f"{night.end:%Y-%m-%d %H:%M:%S%z}"
        rows.append(
            {
                "date": day.isoformat(),
                "deepSleepTime": totals.get("DEEP", 0),
                "shallowSleepTime": totals.get("LIGHT", 0),
                "wakeTime": totals.get("WAKE", 0),
                "start": start,
                "stop": stop,
                "REMTime": totals.get("REM", 0),
                "naps": _naps_text() if day.isoformat() in nap_dates else "",
            }
        )
    return pd.DataFrame(rows)


def _naps_text() -> str:
    """Return a nap with an unrelated date, a defect of the real files."""
    nap = {"start": "2020-01-01 00:00:10+0000", "end": "2020-01-01 00:40:10+0000"}
    return json.dumps([nap], separators=(",", ":"))


def _sport_table(minutes: pd.DataFrame) -> pd.DataFrame:
    """Return one row per workout. Distance is sometimes missing and written as -1."""
    workouts = minutes[minutes["workout"]]
    groups = workouts.index.to_series().groupby(workouts["date"])
    starts = pd.DatetimeIndex(groups.min())
    return pd.DataFrame(
        {
            "type": workouts.groupby("date")["workout_type"].first().to_numpy(),
            "startTime": starts.strftime("%Y-%m-%d %H:%M:%S%z"),
            "sportTime(s)": groups.size().to_numpy() * 60,
            "maxPace(/meter)": 0.0,
            "minPace(/meter)": 0.0,
            "distance(m)": np.where(np.arange(len(starts)) % 4 == 0, -1.0, 5000.0),
            "avgPace(/meter)": 0.0,
            "calories(kcal)": 300.0,
        }
    )


def _to_csv(table: pd.DataFrame) -> str:
    buffer = StringIO()
    table.to_csv(buffer, index=False, lineterminator="\n", doublequote=False, escapechar="\\")
    return buffer.getvalue()
