import { DAY, toTime } from "../format";
import type { Preferences, Report } from "../types";

export type Kind = "work" | "free" | "away";

export interface Night {
  /** Day of waking up, counted from the first day of the chart. */
  day: number;
  time: number;
  /** Hours since midnight of the day of waking up, negative for the evening before. */
  start: number;
  end: number;
  midpoint: number | null;
  kind: Kind;
}

export interface Day {
  day: number;
  time: number;
  /** Share of the day with data, from 0 to 1. */
  known: number;
  free: boolean;
}

export type FreeDays = Pick<Preferences, "free_weekdays" | "holidays">;

export interface Calendar {
  first: number;
  last: number;
  nights: Night[];
  days: Day[];
}

/** Arrange the nights of a report on one calendar. */
export function toCalendar(report: Report, free: FreeDays): Calendar {
  const jetLag = report.social_jet_lag;
  const midpoints = new Map(
    jetLag.status === "ok" ? jetLag.nights.map((night) => [night.date, night.midpoint]) : [],
  );
  const days = report.quality.days;
  const first = toTime(days[0]?.date ?? "");
  const last = toTime(days.at(-1)?.date ?? "");
  const isFree = (date: string) =>
    free.free_weekdays.includes((new Date(toTime(date)).getUTCDay() + 6) % 7) ||
    free.holidays.some((period) => period.first <= date && date <= period.last);

  return {
    first,
    last,
    nights: report.nights.map((night) => {
      const time = toTime(night.date);
      return {
        day: Math.round((time - first) / DAY),
        time,
        start: (Date.parse(`${night.start}Z`) - time) / 3_600_000,
        end: (Date.parse(`${night.end}Z`) - time) / 3_600_000,
        midpoint: midpoints.get(night.date) ?? null,
        kind: night.away ? "away" : isFree(night.date) ? "free" : "work",
      };
    }),
    days: days.map((day) => ({
      day: Math.round((toTime(day.date) - first) / DAY),
      time: toTime(day.date),
      known: day.known,
      free: isFree(day.date),
    })),
  };
}
