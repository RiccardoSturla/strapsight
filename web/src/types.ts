import type { components } from "./schema";

type Schemas = components["schemas"];

export type Config = Schemas["Config"];
export type Preferences = Schemas["PreferencesIn"];
export type Settings = Preferences & { home_zone: string };
export type Report = Schemas["ReportOut"];
export type NotCalculable = Schemas["NotCalculableOut"];
export type Interval = Schemas["IntervalOut"];
export type Regularity = Schemas["RegularityOut"];
export type SocialJetLag = Schemas["SocialJetLagOut"];
export type NightDetail = Schemas["NightOut"];
export type UsualHeartRate = Schemas["UsualHeartRateOut"];
export type BodyAge = Schemas["BodyAgeOut"];
export type BodyPart = Schemas["PartOut"];
export type ActiveWeek = Schemas["ActiveWeekOut"];
export type NightEffects = Schemas["NightEffectsOut"];
export type WorkoutLog = Schemas["WorkoutLogOut"];
export type Workout = Schemas["WorkoutOut"];
export type UsualWorkout = Schemas["UsualWorkoutOut"];
export type Chronotype = Schemas["ChronotypeOut"];
export type Rhythm = Schemas["RhythmOut"];
export type SleepDebt = Schemas["SleepDebtOut"];
