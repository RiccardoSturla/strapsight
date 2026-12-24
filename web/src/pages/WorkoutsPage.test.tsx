import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { makeReport } from "../fixture";
import type { Report } from "../types";
import { WorkoutsPage } from "./WorkoutsPage";

const show = (change: Partial<Report> = {}) => render(<WorkoutsPage report={makeReport(change)} />);
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const text = () => document.body.textContent;
const back = () => userEvent.click(screen.getByRole("button", { name: "Previous workout" }));

it("starts from the last workout and compares each with its own type", async () => {
  show();
  expect(screen.getByText("Friday 19 September")).toBeTruthy();
  expect(title()).toBe("Your heart during the workout");
  expect(text()).toContain("shorter than 10 minutes are not compared");

  await back();
  expect(text()).toContain("All your workouts: type 16");
  expect(text()).toContain("needs 10 workouts of the same type with heart rate, and there are 1");

  await back();
  expect(title()).toBe("Your heart worked harder than usual");
  expect(text()).toContain("18:30 to 19:00, strength training");
  expect(text()).toContain("Average134 bpm");
  expect(text()).toContain("Two minutes after the end it was 6 bpm lower.");
  expect(text()).toContain("between 110 and 130 bpm");
  expect(document.querySelectorAll("circle.heart")).toHaveLength(2);
});

it("says when a workout has no heart rate", async () => {
  show();
  for (let step = 0; step < 3; step++) await back();
  expect(title()).toBe("A workout without enough heart rate");
  expect(text()).toContain("recorded no heart rate in this workout");
  expect(document.querySelector("circle.chosen")).toBeNull();
});

it("says why there is nothing to show", () => {
  show({ workouts: { status: "not_calculable", reason: "no workout" } });
  expect(text()).toContain("Found no workout.");
});

it("shows when and how often there was a workout", () => {
  show();
  expect(text()).toContain("At least one workout in 3 of 3 weeks, and 1 workout in a usual week.");
  const dots = [...document.querySelectorAll("circle.dot")];
  expect(dots).toHaveLength(5);
  // Three Mondays in different weeks, then a Wednesday and a Friday of the last one
  expect(new Set(dots.map((dot) => dot.getAttribute("cy"))).size).toBe(3);
  expect(new Set(dots.map((dot) => dot.getAttribute("cx"))).size).toBe(3);
  expect(screen.getByRole("row", { name: "Strength training 4 1 h 36 min" })).toBeTruthy();
});
