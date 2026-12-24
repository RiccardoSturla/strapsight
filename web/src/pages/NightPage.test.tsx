import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it } from "vitest";
import { makeReport } from "../fixture";
import type { Report } from "../types";
import { NightPage } from "./NightPage";

function Page({ report, first }: { report: Report; first: string | null }) {
  const [date, setDate] = useState(first);
  return <NightPage report={report} date={date} onDate={setDate} />;
}
const show = (first: string | null = null, change: Partial<Report> = {}) =>
  render(<Page report={makeReport(change)} first={first} />);
const title = () => screen.getByRole("heading", { level: 1 }).textContent;

it("starts from the last night and moves to the ones before", async () => {
  show();
  expect(screen.getByText("Sunday 21 September")).toBeTruthy();
  expect(title()).toBe("Your heart beat faster than usual");
  expect(document.body.textContent).toContain("23:30 to 07:00, away from home");
  const next = screen.getByRole("button", { name: "Next night" }) as HTMLButtonElement;
  expect(next.disabled).toBe(true);

  await userEvent.click(screen.getByRole("button", { name: "Previous night" }));
  expect(screen.getByText("Saturday 20 September")).toBeTruthy();
  expect(title()).toBe("A usual night for your heart");
  expect(next.disabled).toBe(false);
});

it("describes the night with its lowest point and its stages", () => {
  show("2025-09-02");
  const text = document.body.textContent;
  expect(text).toContain("Lowest at 01:45 with 45 bpm, in the first half of the night.");
  expect(text).toContain("Asleep7 h 20 min");
  expect(text).toContain("Awake10 min");
  expect(text).toContain("Deep 1 h 30 min, REM 2 h 30 min, Light 3 h 20 min.");
  expect(text).toContain("In 8 of 10 nights it beats between 50 and 53 times");
});

it("goes to the closest night of a date without one", () => {
  const { nights } = makeReport();
  show(null, { nights: nights.filter((night) => night.date !== "2025-09-10") });
  const picker = screen.getByLabelText("Night, by date of waking up");
  fireEvent.change(picker, { target: { value: "2025-09-10" } });
  expect(screen.getByText("Tuesday 9 September")).toBeTruthy();
});

it("says what is missing", () => {
  show("2025-09-04", {
    usual_heart_rate: { status: "not_calculable", reason: "3 of 14 nights needed" },
  });
  expect(title()).toBe("A night without enough heart rate");
  expect(document.body.textContent).toContain("recorded no heart rate in this night");
  expect(document.body.textContent).toContain("3 of 14 nights needed");
});

it("gives a direction only to clear differences", () => {
  show();
  const text = document.body.textContent;
  expect(text).toContain("After a day with a workout2.4 bpm faster40 nights");
  expect(text).toContain(
    "later than usual1.2 bpm calmer12 nights, between \u22121.6 and \u22120.7",
  );
  expect(text).toContain(
    "at least 10,387 stepsNo clear effect30 nights, between \u22120.4 and +0.6",
  );
});

it("says why nothing can be compared", () => {
  show(null, { night_effects: { status: "not_calculable", reason: "too few nights" } });
  expect(document.body.textContent).toContain("Found too few nights.");
});
