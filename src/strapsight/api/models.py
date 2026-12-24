"""The JSON that the API accepts and returns."""

from datetime import date, datetime
from typing import Annotated, Any, Literal, Self
from zoneinfo import ZoneInfo, available_timezones

import pandas as pd
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from strapsight.metrics.activity import RECOMMENDED, ActiveWeek
from strapsight.metrics.body_age import BodyAge, Habit, Part, Sex
from strapsight.metrics.chronotype import FIRST_QUARTER, LAST_QUARTER, Bird, Chronotype
from strapsight.metrics.heart_rate_rhythm import Estimate, HeartRateRhythm
from strapsight.metrics.night_effects import Cause, NightEffects
from strapsight.metrics.regularity import SleepRegularity
from strapsight.metrics.sleep_debt import DEFAULT_TARGET_HOURS, SleepDebt
from strapsight.metrics.sleeping_heart_rate import BIN_MINUTES, NightDetails, UsualHeartRate
from strapsight.metrics.social_jet_lag import SATURDAY, SUNDAY, FreeDays, SocialJetLag
from strapsight.metrics.workouts import LEAD, MIN_MINUTES, TRAIL, WorkoutLog
from strapsight.quality import QualityReport
from strapsight.report import Preferences, Report
from strapsight.result import NotCalculable

Weekday = Annotated[int, Field(ge=0, le=6, description="0 is Monday")]


class Period(BaseModel):
    """Consecutive days, first and last included."""

    model_config = ConfigDict(extra="forbid")

    first: date
    last: date

    @model_validator(mode="after")
    def _in_order(self) -> Self:
        if self.first > self.last:
            raise ValueError("a period ends before it starts")
        return self


class PreferencesIn(BaseModel):
    """What the user can choose."""

    model_config = ConfigDict(extra="forbid")

    free_weekdays: set[Weekday] = {SATURDAY, SUNDAY}
    holidays: list[Period] = Field(default=[], max_length=100)
    sleep_target: float = Field(default=DEFAULT_TARGET_HOURS, ge=4, le=12)
    first_day: date | None = None
    last_day: date | None = None
    age: int | None = Field(default=None, ge=18, le=100)
    sex: Sex | None = None
    height: float | None = Field(default=None, ge=120, le=230)
    weight: float | None = Field(default=None, ge=30, le=300)

    @model_validator(mode="after")
    def _in_order(self) -> Self:
        if self.first_day and self.last_day and self.first_day > self.last_day:
            raise ValueError("the period ends before it starts")
        return self

    def to_preferences(self) -> Preferences:
        """Convert to the settings of the analysis package."""
        holidays = tuple((period.first, period.last) for period in self.holidays)
        return Preferences(
            free_days=FreeDays(frozenset(self.free_weekdays), holidays),
            sleep_target=self.sleep_target,
            first_day=self.first_day,
            last_day=self.last_day,
            age=self.age,
            sex=self.sex,
            height=self.height,
            weight=self.weight,
        )


class SettingsIn(PreferencesIn):
    """Preferences, and the home time zone of the person who made the export."""

    home_zone: str

    @field_validator("home_zone")
    @classmethod
    def _known_zone(cls, value: str) -> str:
        if value not in available_timezones():
            raise ValueError("unknown time zone")
        return value

    def zone(self) -> ZoneInfo:
        """Return the home time zone."""
        return ZoneInfo(self.home_zone)


class Config(BaseModel):
    """What the interface needs to know before anything else."""

    mode: Literal["demo", "private"]
    max_upload_bytes: int


class Problem(BaseModel):
    """Why a request failed. It never repeats what was sent."""

    detail: str


class NotCalculableOut(BaseModel):
    """Takes the place of a result when the data do not support one."""

    status: Literal["not_calculable"] = "not_calculable"
    reason: str


class IntervalOut(BaseModel):
    """A value with its 95% interval."""

    value: float
    low: float
    high: float


class TrendPoint(BaseModel):
    """A value that belongs to a date, or null if it could not be computed."""

    date: date
    value: float | None


class RegularityOut(BaseModel):
    """Sleep Regularity Index, from -100 to 100."""

    status: Literal["ok"] = "ok"
    index: IntervalOut
    day_pairs: int
    away_day_pairs: int
    trend: list[TrendPoint]


class MidpointOut(BaseModel):
    """The midpoint of one night, in hours since local midnight."""

    date: date
    midpoint: float
    free: bool


class SocialJetLagOut(BaseModel):
    """Midpoint of sleep on free days minus workdays, in hours."""

    status: Literal["ok"] = "ok"
    difference: IntervalOut
    free_midpoint: float
    work_midpoint: float
    nights: list[MidpointOut]


class ChronotypeOut(BaseModel):
    """The middle of sleep on free days, in hours since local midnight, compared with others."""

    status: Literal["ok"] = "ok"
    midpoint: IntervalOut
    bird: Bird
    first_quarter: float
    last_quarter: float
    nights: int


class TargetOut(BaseModel):
    """Sleep debt for one target, in hours."""

    target: float
    value: float


class SleepDebtOut(BaseModel):
    """Hours of sleep missing over the last 14 days. Negative for a surplus."""

    status: Literal["ok"] = "ok"
    value: float
    target: float
    by_target: list[TargetOut]
    mean_sleep: float
    nap_hours: float
    valid_days: int
    daily_sleep: list[TrendPoint]
    trend: list[TrendPoint]


class CurvePoint(BaseModel):
    """The average day at one local hour, in beats per minute."""

    hour: float
    observed: float | None
    fitted: float


class RhythmOut(BaseModel):
    """A 24-hour cosine fitted to heart rate."""

    status: Literal["ok"] = "ok"
    mean: IntervalOut
    amplitude: IntervalOut
    peak_hour: IntervalOut
    explained: float
    days: int
    curve: list[CurvePoint]


class DayOut(BaseModel):
    """How much of a local date is known."""

    date: date
    known: float
    night: bool
    away: bool
    problem: str


class ZoneOut(BaseModel):
    """Consecutive nights with the same time difference from home, in minutes."""

    first_night: date
    last_night: date
    nights: int
    from_home: int
    away: bool


class DateShiftOut(BaseModel):
    """How many days late SLEEP_MINUTE was dated, with the evidence."""

    days: int
    matching_nights: int
    compared_nights: int
    steps_minutes_asleep: int | None


class QualityOut(BaseModel):
    """What the export covers, what is missing, and why."""

    days: list[DayOut]
    zones: list[ZoneOut]
    date_shift: DateShiftOut
    recording_interval: int
    one_sided_nights: int
    unplaced_nights: int
    unworn_episodes: int


Stage = Literal["LIGHT", "DEEP", "REM", "WAKE", ""]


class NightOut(BaseModel):
    """A night in local time, by date of waking up."""

    date: date
    start: datetime
    end: datetime
    away: bool
    heart_rate: float | None
    """Mean while asleep."""
    lowest: float | None
    """The lowest mean of one bin of the curve, and its time in hours since falling asleep."""
    lowest_hour: float | None
    curve: list[float | None]
    stages: list[tuple[Stage, int]]
    """In order, each with its minutes."""


class RangeOut(BaseModel):
    """The usual range at one time of the night, in beats per minute."""

    low: float
    high: float


class UsualHeartRateOut(BaseModel):
    """Where heart rate asleep falls in 8 of 10 nights at home."""

    status: Literal["ok"] = "ok"
    low: float
    middle: float
    high: float
    nights: int
    curve: list[RangeOut]


class PartOut(BaseModel):
    """One habit, the value worth zero years and the years it adds."""

    habit: Habit
    value: float
    reference: float
    years: IntervalOut


class BodyAgeOut(BaseModel):
    """Calendar age plus the years of some habits. `age` is null until the user gives it."""

    status: Literal["ok"] = "ok"
    age: int | None
    body_age: IntervalOut | None
    difference: IntervalOut
    parts: list[PartOut]
    days: int
    trend: list[TrendPoint]


class ActiveWeekOut(BaseModel):
    """Minutes of workouts and brisk walking in the last 7 days, and in the weeks before."""

    status: Literal["ok"] = "ok"
    value: float
    workout: float
    usual: float
    reached: int
    known_weeks: int
    recommended: float
    recommended_most: float
    weeks: list[TrendPoint]


class EffectOut(BaseModel):
    """How many beats more the nights after one kind of day have."""

    cause: Cause
    difference: IntervalOut
    nights: int


class NightEffectsOut(BaseModel):
    """A comparison between the nights of one person, with every kind of day at once."""

    status: Literal["ok"] = "ok"
    effects: list[EffectOut]
    nights: int
    many_steps: float | None


class WorkoutOut(BaseModel):
    """One recorded workout. The type is the number in the export."""

    start: datetime
    type: int
    minutes: float
    heart_rate: float | None
    peak: float | None
    fall: float | None
    curve: list[int | None]


class UsualWorkoutOut(BaseModel):
    """The range of the mean heart rate in 8 of 10 workouts of one type."""

    type: int
    low: float
    high: float
    minutes: float
    workouts: int


class WorkoutTypeOut(BaseModel):
    """How often one type was recorded, and for how long in total."""

    type: int
    workouts: int
    hours: float


class HabitOut(BaseModel):
    """How often there was a workout, in whole weeks from Monday to Sunday."""

    status: Literal["ok"] = "ok"
    weeks: int
    weeks_with: int
    usual: float
    longest_run: int


class WorkoutLogOut(BaseModel):
    """Every workout. The curves begin `lead` minutes before and end `trail` minutes after."""

    status: Literal["ok"] = "ok"
    workouts: list[WorkoutOut]
    usual: list[UsualWorkoutOut]
    types: list[WorkoutTypeOut]
    habit: Annotated[HabitOut | NotCalculableOut, Field(discriminator="status")]
    lead: int
    trail: int
    compared_from: int


class RecapOut(BaseModel):
    """What the strap counted, and the nights that stand out by date of waking up."""

    days: int
    heart_beats: int | None
    recorded_hours: float
    steps: int | None
    workouts: int
    workout_hours: float
    longest_workout: float
    main_sport: int | None
    main_sport_workouts: int
    started_workouts: int
    sports: int
    longest_night: date
    latest_night: date | None
    earliest_morning: date | None
    slowest_night: date | None


class ReportOut(BaseModel):
    """The quality of the data and every metric."""

    status: Literal["ok"] = "ok"
    quality: QualityOut
    nights: list[NightOut]
    average_night: float
    curve_minutes: int
    """Minutes in each step of the curves of the nights."""
    usual_heart_rate: Annotated[UsualHeartRateOut | NotCalculableOut, Field(discriminator="status")]
    regularity: Annotated[RegularityOut | NotCalculableOut, Field(discriminator="status")]
    social_jet_lag: Annotated[SocialJetLagOut | NotCalculableOut, Field(discriminator="status")]
    chronotype: Annotated[ChronotypeOut | NotCalculableOut, Field(discriminator="status")]
    sleep_debt: Annotated[SleepDebtOut | NotCalculableOut, Field(discriminator="status")]
    rhythm: Annotated[RhythmOut | NotCalculableOut, Field(discriminator="status")]
    rhythm_with_workouts: Annotated[RhythmOut | NotCalculableOut, Field(discriminator="status")]
    body_age: Annotated[BodyAgeOut | NotCalculableOut, Field(discriminator="status")]
    active_week: Annotated[ActiveWeekOut | NotCalculableOut, Field(discriminator="status")]
    night_effects: Annotated[NightEffectsOut | NotCalculableOut, Field(discriminator="status")]
    workouts: Annotated[WorkoutLogOut | NotCalculableOut, Field(discriminator="status")]
    recap: RecapOut


AnalysisOut = Annotated[ReportOut | NotCalculableOut, Field(discriminator="status")]


def to_json(report: Report | NotCalculable) -> ReportOut | NotCalculableOut:
    """Convert a report to its JSON form."""
    if isinstance(report, NotCalculable):
        return NotCalculableOut(reason=report.reason)
    return ReportOut(
        quality=_quality(report.quality),
        nights=_nights(report.nights, report.details),
        average_night=report.average_night,
        curve_minutes=BIN_MINUTES,
        usual_heart_rate=_usual_heart_rate(report.details.usual),
        regularity=_regularity(report.regularity),
        social_jet_lag=_social_jet_lag(report.social_jet_lag),
        chronotype=_chronotype(report.chronotype),
        sleep_debt=_sleep_debt(report.sleep_debt),
        rhythm=_rhythm(report.rhythm),
        rhythm_with_workouts=_rhythm(report.rhythm_with_workouts),
        body_age=_body_age(report.body_age),
        active_week=_active_week(report.active_week),
        night_effects=_night_effects(report.night_effects),
        workouts=_workouts(report.workouts),
        recap=RecapOut(**vars(report.recap)),
    )


def _nights(nights: pd.DataFrame, details: NightDetails) -> list[NightOut]:
    """Join the nights with their details. One decimal is enough to draw, and saves space."""
    rows = _rows(nights.join(details.summary), "date")
    curves = details.curves.round(1).to_numpy()
    found = []
    for row, curve, stages in zip(rows, curves, details.stages, strict=True):
        length = -(-sum(minutes for _, minutes in stages) // BIN_MINUTES)
        rates = [None if pd.isna(rate) else float(rate) for rate in curve[:length]]
        found.append(NightOut.model_validate({**row, "curve": rates, "stages": stages}))
    return found


def _usual_heart_rate(
    result: UsualHeartRate | NotCalculable,
) -> UsualHeartRateOut | NotCalculableOut:
    if isinstance(result, NotCalculable):
        return NotCalculableOut(reason=result.reason)
    return UsualHeartRateOut(
        low=result.low,
        middle=result.middle,
        high=result.high,
        nights=result.nights,
        curve=[RangeOut(low=low, high=high) for low, high in result.curve.round(1).to_numpy()],
    )


def _quality(quality: QualityReport) -> QualityOut:
    return QualityOut(
        days=[DayOut(**row) for row in _rows(quality.days, "date")],
        zones=[ZoneOut(**vars(zone)) for zone in quality.zones],
        date_shift=DateShiftOut(**vars(quality.date_shift)),
        recording_interval=quality.recording_interval,
        one_sided_nights=quality.one_sided_nights,
        unplaced_nights=quality.unplaced_nights,
        unworn_episodes=quality.unworn_episodes,
    )


def _regularity(result: SleepRegularity | NotCalculable) -> RegularityOut | NotCalculableOut:
    if isinstance(result, NotCalculable):
        return NotCalculableOut(reason=result.reason)
    return RegularityOut(
        index=IntervalOut(value=result.value, low=result.low, high=result.high),
        day_pairs=result.day_pairs,
        away_day_pairs=result.away_day_pairs,
        trend=_trend(result.trend),
    )


def _social_jet_lag(result: SocialJetLag | NotCalculable) -> SocialJetLagOut | NotCalculableOut:
    if isinstance(result, NotCalculable):
        return NotCalculableOut(reason=result.reason)
    return SocialJetLagOut(
        difference=IntervalOut(value=result.value, low=result.low, high=result.high),
        free_midpoint=result.free_midpoint,
        work_midpoint=result.work_midpoint,
        nights=[MidpointOut(**row) for row in _rows(result.midpoints, "date")],
    )


def _chronotype(result: Chronotype | NotCalculable) -> ChronotypeOut | NotCalculableOut:
    if isinstance(result, NotCalculable):
        return NotCalculableOut(reason=result.reason)
    return ChronotypeOut(
        midpoint=IntervalOut(value=result.value, low=result.low, high=result.high),
        bird=result.bird,
        first_quarter=FIRST_QUARTER,
        last_quarter=LAST_QUARTER,
        nights=result.nights,
    )


def _sleep_debt(result: SleepDebt | NotCalculable) -> SleepDebtOut | NotCalculableOut:
    if isinstance(result, NotCalculable):
        return NotCalculableOut(reason=result.reason)
    return SleepDebtOut(
        value=result.value,
        target=result.target,
        by_target=[TargetOut(target=t, value=value) for t, value in result.by_target.items()],
        mean_sleep=result.mean_sleep,
        nap_hours=result.nap_hours,
        valid_days=result.valid_days,
        daily_sleep=_trend(result.daily_sleep),
        trend=_trend(result.trend),
    )


def _rhythm(result: HeartRateRhythm | NotCalculable) -> RhythmOut | NotCalculableOut:
    if isinstance(result, NotCalculable):
        return NotCalculableOut(reason=result.reason)
    return RhythmOut(
        mean=_interval(result.mean),
        amplitude=_interval(result.amplitude),
        peak_hour=_interval(result.peak_hour),
        explained=result.explained,
        days=result.days,
        curve=[CurvePoint(**row) for row in _rows(result.curve, "hour")],
    )


def _body_age(result: BodyAge | NotCalculable) -> BodyAgeOut | NotCalculableOut:
    if isinstance(result, NotCalculable):
        return NotCalculableOut(reason=result.reason)
    difference = IntervalOut(value=result.difference, low=result.low, high=result.high)
    age, body = result.age, None
    if age is not None:
        body = IntervalOut(
            value=age + result.difference, low=age + result.low, high=age + result.high
        )
    return BodyAgeOut(
        age=age,
        body_age=body,
        difference=difference,
        parts=[_part(habit, part) for habit, part in result.parts.items()],
        days=result.days,
        trend=_trend(result.trend),
    )


def _active_week(result: ActiveWeek | NotCalculable) -> ActiveWeekOut | NotCalculableOut:
    if isinstance(result, NotCalculable):
        return NotCalculableOut(reason=result.reason)
    return ActiveWeekOut(
        value=result.value,
        workout=result.workout,
        usual=result.usual,
        reached=result.reached,
        known_weeks=result.known_weeks,
        recommended=RECOMMENDED[0],
        recommended_most=RECOMMENDED[1],
        weeks=_trend(result.weeks),
    )


def _night_effects(result: NightEffects | NotCalculable) -> NightEffectsOut | NotCalculableOut:
    if isinstance(result, NotCalculable):
        return NotCalculableOut(reason=result.reason)
    return NightEffectsOut(
        effects=[
            EffectOut(
                cause=effect.cause,
                difference=IntervalOut(value=effect.value, low=effect.low, high=effect.high),
                nights=effect.nights,
            )
            for effect in result.effects
        ],
        nights=result.nights,
        many_steps=result.many_steps,
    )


def _known(value: float) -> float | None:
    return None if pd.isna(value) else float(value)


def _workouts(result: WorkoutLog | NotCalculable) -> WorkoutLogOut | NotCalculableOut:
    if isinstance(result, NotCalculable):
        return NotCalculableOut(reason=result.reason)
    return WorkoutLogOut(
        workouts=[
            WorkoutOut(
                start=row["start"],
                type=row["type"],
                minutes=row["minutes"],
                heart_rate=_known(row["heart_rate"]),
                peak=_known(row["peak"]),
                fall=_known(row["fall"]),
                curve=[None if pd.isna(rate) else round(rate) for rate in curve],
            )
            for row, curve in zip(result.workouts.to_dict("records"), result.curves, strict=True)
        ],
        usual=[UsualWorkoutOut(**vars(usual)) for usual in result.usual],
        types=[WorkoutTypeOut.model_validate(row) for row in result.types.to_dict("records")],
        habit=NotCalculableOut(reason=result.habit.reason)
        if isinstance(result.habit, NotCalculable)
        else HabitOut(**vars(result.habit)),
        lead=LEAD,
        trail=TRAIL,
        compared_from=MIN_MINUTES,
    )


def _part(habit: Habit, part: Part) -> PartOut:
    years = IntervalOut(value=part.years, low=part.low, high=part.high)
    return PartOut(habit=habit, value=part.value, reference=part.reference, years=years)


def _interval(estimate: Estimate) -> IntervalOut:
    return IntervalOut(value=estimate.value, low=estimate.low, high=estimate.high)


def _trend(series: pd.Series[float]) -> list[TrendPoint]:
    return [TrendPoint(**row) for row in _rows(series.to_frame("value"), "date")]


def _rows(table: pd.DataFrame, index: str) -> list[dict[str, Any]]:
    """Return one dictionary per row, index included. Missing values become null in JSON."""
    rows = table.rename_axis(index).reset_index().to_dict("records")
    return [{str(name): value for name, value in row.items()} for row in rows]
