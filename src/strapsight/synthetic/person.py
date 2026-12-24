"""An invented person: habits, trips, and the nights that follow from them."""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import numpy as np

SATURDAY = 5
TRAVEL_TIME = time(16, tzinfo=UTC)


@dataclass(frozen=True)
class Trip:
    """A stay in another time zone. The clock changes at `TRAVEL_TIME` on both travel days."""

    departure: date
    back: date
    zone: str


@dataclass(frozen=True)
class Person:
    """Parameters that define the true values of a synthetic export."""

    first_day: date = date(2025, 8, 4)
    days: int = 140
    home_zone: str = "Europe/Berlin"
    trip: Trip | None = Trip(date(2025, 9, 10), date(2025, 9, 20), "America/New_York")

    midsleep_hour: float = 3.25
    midsleep_sd_hours: float = 0.4
    free_day_delay_hours: float = 1.25
    sleep_hours: float = 7.4
    sleep_sd_hours: float = 0.6

    heart_rate_mean: float = 66.0
    heart_rate_amplitude: float = 9.0
    heart_rate_peak_hour: float = 15.5
    heart_rate_noise_sd: float = 4.0
    awake_heart_rate: float = 0.0
    """Beats per minute added while awake. Above zero, the day is no longer a pure wave."""
    commute_hours: tuple[float, ...] = ()
    """When a half-hour walk to or from work begins, on workdays."""
    commute_steps: tuple[int, int] = (5, 110)
    """Range of the steps in a minute of those walks."""
    varied_workouts: bool = False
    """Workouts of three types, with some left out. Otherwise the same one every third day."""
    heart_rate_lag: float = 0.0
    """Minutes that heart rate takes to follow a workout, as a time constant."""
    workout_effect: float = 0.0
    """Beats per minute added to the night after a workout."""
    late_effect: float = 0.0
    """Beats per minute added to a night that starts an hour later than the average workday."""
    walking_share: float = 0.2
    """Share of the minutes between 7:00 and 23:00 with some steps, walks to work left out."""
    heart_rate_interval: int = 1
    """Minutes between two heart rate records, a setting users can change."""

    missing_night_share: float = 0.03
    """Share of nights without the strap."""
    evening_charge_share: float = 0.35
    """Share of days on which the strap is charged in the evening."""

    def zone_at(self, moment: datetime) -> ZoneInfo:
        """Return the time zone the person is in."""
        if self.trip:
            left = datetime.combine(self.trip.departure, TRAVEL_TIME)
            returned = datetime.combine(self.trip.back, TRAVEL_TIME)
            if left <= moment < returned:
                return ZoneInfo(self.trip.zone)
        return ZoneInfo(self.home_zone)


DEMO_PERSON = Person(
    days=365,
    trip=Trip(date(2026, 3, 4), date(2026, 3, 16), "America/New_York"),
    heart_rate_mean=56.0,
    heart_rate_amplitude=4.0,
    awake_heart_rate=14.0,
    commute_hours=(8.0, 17.75),
    commute_steps=(80, 115),
    varied_workouts=True,
    heart_rate_lag=2.5,
    workout_effect=2.5,
    late_effect=1.5,
    walking_share=0.07,
)
"""The invented person of the demo. As in real life, heart rate jumps after waking up."""


@dataclass(frozen=True)
class Night:
    """The true sleep period of one night, dated by the day of waking up."""

    wake_date: date
    start: datetime
    end: datetime
    recorded: bool


def make_nights(person: Person, rng: np.random.Generator) -> list[Night]:
    """Draw one night per day. Weekend nights are later by the free-day delay.

    A night that would overlap a change of time zone is left out: it was spent travelling.
    """
    nights = []
    # The first day has no night: it would start before the recording.
    for offset in range(1, person.days):
        day = person.first_day + timedelta(days=offset)
        delay = person.free_day_delay_hours if day.weekday() >= SATURDAY else 0.0
        midsleep = person.midsleep_hour + delay + rng.normal(0, person.midsleep_sd_hours)
        half = max(4.0, rng.normal(person.sleep_hours, person.sleep_sd_hours)) / 2

        zone = person.zone_at(datetime.combine(day, time(6), UTC))
        midnight = datetime.combine(day, time(), zone).astimezone(UTC)
        start = _to_minute(midnight + timedelta(hours=midsleep - half))
        end = _to_minute(midnight + timedelta(hours=midsleep + half))
        recorded = bool(rng.random() >= person.missing_night_share)
        if person.zone_at(start) == zone == person.zone_at(end):
            nights.append(Night(day, start, end, recorded))
    return nights


def _to_minute(moment: datetime) -> datetime:
    return moment.replace(second=0, microsecond=0)
