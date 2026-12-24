import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { makeReport } from "../fixture";
import type { BodyAge } from "../types";
import { BodyPage } from "./BodyPage";

const onAge = vi.fn();
function show(change: Partial<BodyAge> = {}) {
  const body = makeReport().body_age;
  if (body.status !== "ok") throw new Error();
  render(<BodyPage report={makeReport({ body_age: { ...body, ...change } })} onAge={onAge} />);
  return screen.getByRole("heading", { level: 1 }).textContent;
}

it("gives the age with its range and its parts", () => {
  expect(show()).toBe("2.4 years younger than your calendar says");
  const text = document.body.textContent;
  expect(text).toContain("31.6");
  expect(text).toContain("Between 29.8 and 33.5. Your calendar says 34.");
  expect(text).toContain("Heart rate asleep−0.9 years52 bpm, goal 62");
  expect(text).toContain("Steps and training−1.1 years9,000 steps a day, goal 8,000");
  expect(text).toContain("Strength trainingGoal reached85 min a week, goal 40");
  expect(text).toContain("Your heart through the day");
  expect(screen.queryByRole("button", { name: "Add your age" })).toBeNull();
});

it.each([
  [{ value: 1.5, low: 0.2, high: 3 }, "1.5 years older than your calendar says"],
  [{ value: -0.9, low: -3, high: 1.2 }, "About as old as your calendar says"],
])("claims a side only if the whole range is on it", (difference, title) => {
  expect(show({ difference })).toBe(title);
});

it("gives only the difference without an age, and asks for it", async () => {
  show({ age: null, body_age: null });
  expect(document.body.textContent).toContain("−2.4");
  expect(document.body.textContent).toContain("Between −4.2 and −0.5 years, compared with");
  await userEvent.click(screen.getByRole("button", { name: "Add your age" }));
  expect(onAge).toHaveBeenCalledOnce();
});

it("asks for height and weight, and shows them once known", async () => {
  show();
  await userEvent.click(screen.getByRole("button", { name: "Add your height and weight" }));
  expect(onAge).toHaveBeenCalled();
  cleanup();

  const years = { value: 0.6, low: 0.5, high: 0.7 };
  show({ parts: [{ habit: "weight", value: 25.9, reference: 23.75, years }] });
  const text = document.body.textContent;
  expect(text).toContain("Weight for your height+0.6 yearsBody mass index 25.9, goal 20 to 25");
  expect(text).toContain("Strength training is left out");
  expect(screen.queryByRole("button", { name: "Add your height and weight" })).toBeNull();
});

it("says why there is no result", () => {
  const reason = "3 of 14 days with steps needed";
  const report = makeReport({ body_age: { status: "not_calculable", reason } });
  render(<BodyPage report={report} onAge={onAge} />);
  expect(document.body.textContent).toContain(reason);
});
