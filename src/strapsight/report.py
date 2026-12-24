"""One report with everything the app shows."""

from dataclasses import dataclass, field
from datetime import date
from zoneinfo import ZoneInfo

import pandas as pd

from strapsight.metrics.activity import ActiveWeek, active_week
from strapsight.metrics.body_age import BodyAge, Sex, body_age
from strapsight.metrics.chronotype import Chronotype, chronotype
from strapsight.metrics.heart_rate_rhythm import HeartRateRhythm, heart_rate_rhythm
from strapsight.metrics.night_effects import NightEffects, night_effects
from strapsight.metrics.regularity import SleepRegularity, sleep_regularity
from strapsight.metrics.sleep_debt import DEFAULT_TARGET_HOURS, SleepDebt, sleep_debt
from strapsight.metrics.sleeping_heart_rate import NightDetails, night_details
from strapsight.metrics.social_jet_lag import FreeDays, SocialJetLag, social_jet_lag
from strapsight.metrics.workouts import WorkoutLog, workout_log
from strapsight.quality import QualityReport, assess_quality
from strapsight.recap import Recap, make_recap
from strapsight.result import NotCalculable
from strapsight.timeline import Timeline, build_timeline


@dataclass(frozen=True)
class Preferences:
    """What the user can choose. No export contains it."""

    free_days: FreeDays = field(default_factory=FreeDays)
    sleep_target: float = DEFAULT_TARGET_HOURS
    """Hours per day."""
    first_day: date | None = None
    """Start of the period to analyse. The whole recording if missing."""
    last_day: date | None = None
    age: int | None = None
    """Asked, because the export has it only in the file that is never opened."""
    sex: Sex | None = None
    height: float | None = None
    """In centimetres."""
    weight: float | None = None
    """In kilograms."""

    @property
    def body_mass_index(self) -> float | None:
        """Weight divided by the square of the height in metres, if both are known."""
        if self.height is None or self.weight is None:
            return None
        return self.weight / (self.height / 100) ** 2


@dataclass(frozen=True)
class Report:
    """The quality of the data and the metrics, each with a result or a reason."""

    quality: QualityReport
    nights: pd.DataFrame
    """One row per night, by date of waking up: `start` and `end` in local time, and `away`."""
    details: NightDetails
    """The same nights from the inside."""
    average_night: float
    """Mean hours from falling asleep to waking up, trips included."""
    regularity: SleepRegularity | NotCalculable
    social_jet_lag: SocialJetLag | NotCalculable
    chronotype: Chronotype | NotCalculable
    sleep_debt: SleepDebt | NotCalculable
    rhythm: HeartRateRhythm | NotCalculable
    rhythm_with_workouts: HeartRateRhythm | NotCalculable
    body_age: BodyAge | NotCalculable
    active_week: ActiveWeek | NotCalculable
    night_effects: NightEffects | NotCalculable
    workouts: WorkoutLog | NotCalculable
    recap: Recap


def analyse(
    tables: dict[str, pd.DataFrame], home_zone: ZoneInfo, preferences: Preferences | None = None
) -> Report | NotCalculable:
    """Turn the tables of an export into a report."""
    timeline = build_timeline(tables, home_zone)
    if isinstance(timeline, NotCalculable):
        return timeline
    return make_report(timeline, preferences)


def make_report(
    timeline: Timeline, preferences: Preferences | None = None
) -> Report | NotCalculable:
    """Run every metric on a timeline, or on the chosen part of it."""
    chosen = preferences or Preferences()
    if chosen.first_day or chosen.last_day:
        timeline = timeline.between(chosen.first_day or date.min, chosen.last_day or date.max)
    if timeline.nights.empty:
        return NotCalculable("no night was recorded in this period")

    offset = pd.to_timedelta(timeline.nights["utc_offset"], unit="min")
    nights = pd.DataFrame(
        {
            "start": timeline.nights["start"].dt.tz_localize(None) + offset,
            "end": timeline.nights["end"].dt.tz_localize(None) + offset,
            "away": timeline.nights["away"],
        }
    )
    regularity = sleep_regularity(timeline)
    details = night_details(timeline)
    return Report(
        quality=assess_quality(timeline),
        nights=nights,
        details=details,
        average_night=(nights["end"] - nights["start"]).mean() / pd.Timedelta(hours=1),
        regularity=regularity,
        social_jet_lag=social_jet_lag(timeline, chosen.free_days),
        chronotype=chronotype(timeline, chosen.free_days),
        sleep_debt=sleep_debt(timeline, chosen.sleep_target),
        rhythm=heart_rate_rhythm(timeline),
        rhythm_with_workouts=heart_rate_rhythm(timeline, include_workouts=True),
        body_age=body_age(
            timeline,
            details.summary["heart_rate"],
            regularity,
            chosen.age,
            chosen.sex,
            chosen.body_mass_index,
        ),
        active_week=active_week(timeline),
        night_effects=night_effects(timeline, details.summary["heart_rate"]),
        workouts=workout_log(timeline),
        recap=make_recap(timeline, details.summary["lowest"]),
    )
