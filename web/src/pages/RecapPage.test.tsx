import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { makeReport } from "../fixture";
import type { Report } from "../types";
import { RecapPage } from "./RecapPage";

const show = (change?: Partial<Report>) => render(<RecapPage report={makeReport(change)} />);
const cards = () => screen.getAllByRole("listitem").map((card) => card.textContent);

it("tells the counts and the records", () => {
  show();
  expect(screen.getByRole("heading").textContent).toBe("Your 21 days in 9 cards");
  expect(cards()).toEqual([
    "Your heart beat at least1.9 million timesCounted in the 480 hours the strap was listening.",
    "Your bird is theNightjarIt wakes up at dusk. Mornings are for other birds. On free days the middle of your night is at 04:30.",
    "Your latest night began at23:30The night before Saturday 6 September. You still slept until 07:00.",
    "You took160,000 stepsAt 70 cm a step that is about 112 km.",
    "You trained for2 h 06 min5 workouts. The longest lasted 30 min.",
    "Your sport wasStrength training4 of the 5 workouts you started, among 2 different sports.",
    "Your longest night lasted7 h 30 minThe night before Friday 5 September, from 23:30 to 07:00.",
    "Your heart went as slow as45 bpmThe night before Wednesday 3 September, around 01:45. It is an average of 10 minutes.",
    "Your earliest morning was at07:00The night before Sunday 7 September. Hopefully for a good reason.",
  ]);
});

it("compares long walks with a trip, and calls a year a year", () => {
  const { recap } = makeReport();
  show({ recap: { ...recap, days: 365, steps: 3_300_000 } });
  expect(screen.getByRole("heading").textContent).toBe("Your year in 9 cards");
  expect(cards()[3]).toBe(
    "You took3.3 million stepsAt 70 cm a step that is about 2,310 km, farther than from Berlin to Lisbon.",
  );
});

it("leaves out the cards without data", () => {
  const { recap } = makeReport();
  const nothing = {
    heart_beats: null,
    steps: null,
    workouts: 0,
    main_sport: null,
    slowest_night: null,
    latest_night: null,
    earliest_morning: null,
  };
  show({
    recap: { ...recap, ...nothing },
    chronotype: { status: "not_calculable", reason: "6 of 8 nights needed" },
  });
  expect(cards()).toHaveLength(1);
});

it("names the sport only when it is known", () => {
  const { recap } = makeReport();
  show({ recap: { ...recap, main_sport: 9999 } });
  expect(cards().join()).not.toContain("Your sport was");
});
