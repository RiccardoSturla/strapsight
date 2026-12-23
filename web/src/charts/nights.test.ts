import { expect, it } from "vitest";
import { makeReport } from "../fixture";
import { toCalendar } from "./nights";

const free = { free_weekdays: [5, 6], holidays: [{ first: "2025-09-03", last: "2025-09-04" }] };

it("places each night by its day of waking up, with evening hours below zero", () => {
  const [first] = toCalendar(makeReport(), free).nights;
  expect(first).toMatchObject({ day: 0, start: -0.5, end: 7, midpoint: 3.25, kind: "work" });
});

it("knows holidays and trips even when social jet lag cannot be calculated", () => {
  const report = makeReport({ social_jet_lag: { status: "not_calculable", reason: "" } });
  const calendar = toCalendar(report, free);
  expect(calendar.days.filter((day) => day.free).map((day) => day.day)).toEqual([
    2, 3, 5, 6, 12, 13, 19, 20,
  ]);
  expect(calendar.nights.slice(-3).map((night) => night.kind)).toEqual(["work", "away", "away"]);
});

it("leaves an empty place for a night without data", () => {
  const report = makeReport();
  report.nights.splice(4, 1);
  expect(
    toCalendar(report, free)
      .nights.map((night) => night.day)
      .slice(3, 5),
  ).toEqual([3, 5]);
});
