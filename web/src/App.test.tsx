import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { makeReport } from "./fixture";

const requests: unknown[] = [];
let answer: unknown;
let status = 200;

beforeEach(() => {
  requests.length = 0;
  answer = makeReport();
  status = 200;
  vi.stubGlobal("fetch", async (_: string, init?: RequestInit) => {
    requests.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(answer), { status });
  });
});

it("shows one bar per night and every metric with its range", async () => {
  const { container } = render(<App />);
  await screen.findByRole("heading", { name: /1 September 2025 to 21 September 2025/ });

  expect(container.querySelectorAll("rect.night")).toHaveLength(21);
  expect(container.querySelectorAll("rect.night.free")).toHaveLength(4);
  expect(container.querySelectorAll("rect.night.away")).toHaveLength(2);
  expect(screen.getByRole("tab", { name: /regularity/ }).textContent).toContain(
    "85 out of 100Between 83 and 86",
  );
  expect(screen.getByRole("tab", { name: /jet lag/ }).textContent).toContain(
    "1 h 15 min laterBetween 1 h and 1 h 30 min",
  );
  expect(screen.getByRole("tab", { name: /debt/ }).textContent).toContain("7 h short");
});

it("tells free days apart by shape and position, not only by color", async () => {
  const { container } = render(<App />);
  await userEvent.click(await screen.findByRole("tab", { name: /jet lag/ }));

  expect(container.querySelectorAll(".actogram path.free")).toHaveLength(4);
  expect(container.querySelectorAll(".actogram circle.work")).toHaveLength(15);
  expect(container.querySelector(".actogram")?.textContent).toContain("Free");
  expect(container.querySelectorAll(".actogram .marked")).toHaveLength(6 + 1); // free days, one gap
});

it("changes the target without asking the server again", async () => {
  render(<App />);
  await userEvent.click(await screen.findByRole("tab", { name: /debt/ }));
  await userEvent.click(screen.getByRole("button", { name: "7 h" }));

  expect(screen.getByRole("tab", { name: /debt/ }).textContent).toContain("7 h extra");
  expect(requests).toHaveLength(1);
});

it("reads nights with the arrow keys", async () => {
  render(<App />);
  const chart = await screen.findByRole("slider");
  chart.focus();
  await userEvent.keyboard("{ArrowRight}{ArrowLeft}");

  expect(chart.getAttribute("aria-valuetext")).toBe(
    "Saturday 20 September: 23:30 to 07:00. Away from home.",
  );
});

it("explains a result that cannot be calculated", async () => {
  const reason = "5 of 8 nights before free days needed";
  answer = makeReport({ social_jet_lag: { status: "not_calculable", reason } });
  render(<App />);
  const tab = await screen.findByRole("tab", { name: /jet lag/ });
  expect(tab.textContent).toContain("Not calculable");
  await userEvent.click(tab);

  expect(screen.getByRole("tabpanel").textContent).toContain(reason);
});

it("sends the settings and keeps the report if they are refused", async () => {
  render(<App />);
  await screen.findByRole("tab", { name: /debt/ });
  await userEvent.click(screen.getByRole("button", { name: "Settings" }));
  const dialog = within(screen.getByRole("dialog"));
  await userEvent.click(dialog.getByLabelText("Fri"));
  await userEvent.selectOptions(dialog.getByLabelText(/Sleep target/), "7 h 30 min");
  answer = { detail: "last_day: the period ends before it starts" };
  status = 422;
  await userEvent.click(dialog.getByRole("button", { name: "Update the report" }));

  expect((await screen.findByRole("alert")).textContent).toContain(
    "the period ends before it starts",
  );
  expect(screen.getByRole("tab", { name: /debt/ })).toBeTruthy();
  expect(requests[1]).toEqual({
    free_weekdays: [5, 6, 4],
    holidays: [],
    sleep_target: 7.5,
    first_day: null,
    last_day: null,
  });
});
