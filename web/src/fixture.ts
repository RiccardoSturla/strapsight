import type { Report } from "./types";

const date = (day: number) => new Date(Date.UTC(2025, 8, 1 + day)).toISOString().slice(0, 10);
const isFree = (day: number) => day % 7 >= 5; // 1 September 2025 is a Monday

/** A small invented report: three weeks, with a trip on the last two days. */
export function makeReport(change: Partial<Report> = {}): Report {
  const days = Array.from({ length: 21 }, (_, day) => day);
  const home = days.filter((day) => day < 19);
  const interval = { value: 1.25, low: 1, high: 1.5 };
  return {
    status: "ok",
    quality: {
      days: days.map((day) => ({
        date: date(day),
        known: day === 3 ? 0.5 : 1,
        night: true,
        away: day >= 19,
        problem: day === 3 ? "strap charging or not worn" : "",
      })),
      zones: [
        {
          first_night: date(0),
          last_night: date(18),
          nights: 19,
          from_home: 0,
          away: false,
        },
        {
          first_night: date(19),
          last_night: date(20),
          nights: 2,
          from_home: -330,
          away: true,
        },
      ],
      date_shift: {
        days: 1,
        matching_nights: 21,
        compared_nights: 21,
        steps_minutes_asleep: 0,
      },
      recording_interval: 1,
      one_sided_nights: 0,
      unplaced_nights: 0,
      unworn_episodes: 2,
    },
    nights: days.map((day) => ({
      date: date(day),
      start: `${date(day - 1)}T23:30:00`,
      end: `${date(day)}T07:00:00`,
      away: day >= 19,
      heart_rate: day === 3 ? null : 50 + (day === 20 ? 9 : day % 3),
      lowest: day === 3 ? null : 45,
      lowest_hour: day === 3 ? null : 2.25,
      curve: Array.from({ length: 45 }, (_, bin) => (day === 3 ? null : 55 - bin / 10)),
      stages: [
        ["LIGHT", 200],
        ["DEEP", 90],
        ["WAKE", 10],
        ["REM", 150],
      ],
    })),
    average_night: 7.5,
    curve_minutes: 10,
    usual_heart_rate: {
      status: "ok",
      low: 49.5,
      middle: 51,
      high: 52.5,
      nights: 18,
      curve: Array.from({ length: 40 }, () => ({ low: 48, high: 56 })),
    },
    regularity: {
      status: "ok",
      index: { value: 84.6, low: 83.9, high: 85.4 },
      day_pairs: 18,
      away_day_pairs: 2,
      trend: days.map((day) => ({ date: date(day), value: day < 5 ? null : 80 + day / 4 })),
    },
    social_jet_lag: {
      status: "ok",
      difference: interval,
      free_midpoint: 4.5,
      work_midpoint: 3.25,
      nights: home.map((day) => ({
        date: date(day),
        midpoint: isFree(day) ? 4.5 : 3.25,
        free: isFree(day),
      })),
    },
    chronotype: {
      status: "ok",
      midpoint: { value: 4.5, low: 4.4, high: 4.6 },
      bird: "nightjar",
      first_quarter: 2.4,
      last_quarter: 4.25,
      nights: 9,
    },
    sleep_debt: {
      status: "ok",
      value: 7,
      target: 8,
      by_target: [
        { target: 7, value: -7 },
        { target: 8, value: 7 },
        { target: 9, value: 21 },
      ],
      mean_sleep: 7.5,
      nap_hours: 1.5,
      valid_days: 14,
      daily_sleep: days.map((day) => ({ date: date(day), value: day === 12 ? null : 7.5 })),
      trend: [],
    },
    rhythm: {
      status: "ok",
      mean: { value: 66, low: 65.5, high: 66.5 },
      amplitude: { value: 9, low: 8.5, high: 9.5 },
      peak_hour: { value: 0.1, low: 23.5, high: 0.7 },
      explained: 0.774,
      days: 19,
      curve: Array.from({ length: 24 }, (_, hour) => ({
        hour: hour + 0.5,
        observed: hour === 4 ? null : 60 + hour,
        fitted: 60 + hour / 2,
      })),
    },
    rhythm_with_workouts: { status: "not_calculable", reason: "3 of 14 days needed" },
    body_age: {
      status: "ok",
      age: 34,
      body_age: { value: 31.6, low: 29.8, high: 33.5 },
      difference: { value: -2.4, low: -4.2, high: -0.5 },
      parts: [
        {
          habit: "heart_rate",
          value: 62,
          reference: 72,
          years: { value: -0.9, low: -1.1, high: -0.7 },
        },
        {
          habit: "steps",
          value: 9000,
          reference: 8000,
          years: { value: -1.1, low: -2, high: 0.1 },
        },
        {
          habit: "strength",
          value: 85,
          reference: 40,
          years: { value: 0, low: 0, high: 0 },
        },
        {
          habit: "regularity",
          value: 84.6,
          reference: 81,
          years: { value: -0.4, low: -2, high: 1.5 },
        },
      ],
      days: 20,
      trend: days.map((day) => ({ date: date(day), value: day < 14 ? null : -2 - day / 50 })),
    },
    active_week: {
      status: "ok",
      value: 170,
      workout: 30,
      usual: 140,
      reached: 1,
      known_weeks: 2,
      recommended: 150,
      recommended_most: 300,
      weeks: [
        { date: date(6), value: 110 },
        { date: date(13), value: null },
        { date: date(20), value: 170 },
      ],
    },
    night_effects: {
      status: "ok",
      effects: [
        { cause: "workout", difference: { value: 2.4, low: 1.9, high: 2.9 }, nights: 40 },
        { cause: "late", difference: { value: -1.2, low: -1.6, high: -0.7 }, nights: 12 },
        { cause: "steps", difference: { value: 0.1, low: -0.4, high: 0.6 }, nights: 30 },
      ],
      nights: 120,
      many_steps: 10_387,
    },
    workouts: {
      status: "ok",
      workouts: [0, 7, 14, 16, 18].map((day) => ({
        start: `${date(day)}T18:30:00`,
        type: day === 16 ? 4 : 52,
        minutes: day === 18 ? 6 : 30,
        heart_rate: day === 7 ? null : 120 + day,
        peak: day === 7 ? null : 150 + day,
        fall: day === 7 ? null : 20 - day,
        curve: Array.from({ length: day === 18 ? 21 : 45 }, (_, minute) =>
          day === 7 ? null : 90 + minute,
        ),
      })),
      usual: [{ type: 52, low: 110, high: 130, minutes: 30, workouts: 12 }],
      types: [
        { type: 52, workouts: 4, hours: 1.6 },
        { type: 4, workouts: 1, hours: 0.5 },
      ],
      habit: { status: "ok", weeks: 3, weeks_with: 3, usual: 1, longest_run: 3 },
      lead: 5,
      trail: 10,
      compared_from: 10,
    },
    recap: {
      days: 21,
      heart_beats: 1_900_000,
      recorded_hours: 480,
      steps: 160_000,
      workouts: 5,
      workout_hours: 2.1,
      longest_workout: 0.5,
      longest_night: date(4),
      latest_night: date(5),
      earliest_morning: date(6),
    },
    ...change,
  };
}
