import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeReport } from "../fixture";
import type { Report } from "../types";
import { complete, move } from "./order";
import { YearPage } from "./YearPage";

const free = { free_weekdays: [5, 6], holidays: [] };
const onNight = vi.fn();
const show = (change?: Partial<Report>) =>
  render(<YearPage report={makeReport(change)} free={free} onNight={onNight} />);
const chapters = () =>
  screen.getAllByRole("heading", { level: 2 }).map((title) => title.textContent);

beforeEach(() => localStorage.clear());

it("draws one ray per night, and marks free days by shape too", () => {
  const { container } = show();
  expect(container.querySelectorAll(".ray")).toHaveLength(21);
  expect(container.querySelectorAll(".ray.free circle")).toHaveLength(4);
  expect(container.querySelectorAll(".ray.away")).toHaveLength(2);
  expect(screen.getByRole("slider").textContent).toContain("Average night7 h 30 min21 nights");
});

it("reads the wheel with the arrow keys and by position", async () => {
  show();
  const wheel = screen.getByRole("slider");
  wheel.focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(wheel.getAttribute("aria-valuetext")).toBe("Mon 1 Sept, 7 h 30 min, 23:30 to 07:00");
  await userEvent.keyboard("{ArrowLeft}");
  expect(wheel.getAttribute("aria-valuetext")).toContain("Sun 21 Sept");

  wheel.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
  fireEvent.pointerMove(wheel, { clientX: 200, clientY: 390 }); // the bottom is the middle night
  expect(wheel.getAttribute("aria-valuetext")).toContain("Thu 11 Sept");
  fireEvent.pointerMove(wheel, { clientX: 200, clientY: 210 });
  expect(wheel.getAttribute("aria-valuetext")).toContain("Average night");
});

it("opens the night that was selected on the wheel, also after the wheel loses it", async () => {
  show();
  expect(screen.queryByRole("button", { name: /^Open the night/ })).toBeNull();
  screen.getByRole("slider").focus();
  await userEvent.keyboard("{ArrowRight}{ArrowRight}");
  await userEvent.click(screen.getByRole("button", { name: "Open the night before Tue 2 Sept" }));
  expect(onNight).toHaveBeenCalledWith("2025-09-02");
});

it("says each result in plain words, with its range and source", () => {
  show();
  const text = document.body.textContent;
  expect(text).toContain("92 times in 100");
  expect(text).toContain("one time zone west, as from Berlin to London");
  expect(text).toContain("Between 1 h and 1 h 30 min");
  expect(text).toContain("0.9 nights of sleep less than your target");
  expect(text).toContain("lowest around 00:30 and highest around 23:30");
  expect(text).toContain("Phillips et al., 2017");
  expect(screen.getByRole("heading", { name: "20 of 21 days are complete" })).toBeTruthy();
  expect(text).toContain("1 day: strap charging or not worn");
});

it("gives the bird of the middle of the night on free days", () => {
  show();
  expect(screen.getByRole("button", { name: /Your bird/ }).textContent).toBe(
    "Your birdNightjarLater than 3 in 4 people",
  );
  expect(screen.getByRole("img", { name: /^Yours is/ }).getAttribute("aria-label")).toBe(
    "Yours is 04:30. Half of the people are between 02:24 and 04:15.",
  );
  expect(document.body.textContent).toContain("Between 04:24 and 04:36.");
});

it("counts the active minutes next to the recommendation", () => {
  const { container } = show();
  expect(screen.getByRole("button", { name: /Active minutes/ }).textContent).toBe(
    "Active minutes170 minin 7 days, usually 140",
  );
  const text = document.body.textContent;
  expect(text).toContain("30 in workouts and 140 of brisk walking");
  expect(text).toContain("recommends 150 to 300 a week, and you reached 150 in 1 of 2 weeks");
  expect(container.querySelectorAll("#activity rect.total")).toHaveLength(2);
  expect(screen.getByRole("cell", { name: "Too few complete days" })).toBeTruthy();
});

it("changes the target in the tile and in the chapter", async () => {
  show();
  await userEvent.click(screen.getByRole("button", { name: "7 h" }));
  expect(screen.getByRole("button", { name: /Sleep balance/ }).textContent).toContain("7 hextra");
  expect(document.body.textContent).toContain("1.0 nights of sleep more than your target");
});

describe("headline", () => {
  const difference = (value: number, low: number, high: number) => {
    const jetLag = makeReport().social_jet_lag;
    if (jetLag.status !== "ok") throw new Error();
    return { social_jet_lag: { ...jetLag, difference: { value, low, high } } };
  };

  it.each([
    [1.2, 1, 1.4, "Your nights move later on free days"],
    [-1.2, -1.4, -1, "Your nights move earlier on free days"],
    [0.2, -0.1, 0.5, "No clear change between workdays and free days"],
  ])("follows the range of the result (%f)", (value, low, high, title) => {
    show(difference(value, low, high));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
  });

  it("does not claim anything without a result", () => {
    const reason = "5 of 8 nights before free days needed";
    const missing = { status: "not_calculable", reason } as const;
    show({ social_jet_lag: missing, chronotype: missing });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Every night, in one picture",
    );
    expect(screen.getByRole("button", { name: /Your bird/ }).textContent).toContain("Not enough");
    expect(document.body.textContent).toContain(reason);
  });
});

describe("order of the page", () => {
  const arrange = () => userEvent.click(screen.getByRole("button", { name: "Arrange this page" }));
  const restore = () => screen.queryByRole("button", { name: "Restore the original order" });
  const done = () => userEvent.click(screen.getByRole("button", { name: "Done" }));

  it("follows the arrows, and is remembered", async () => {
    const view = show();
    expect(chapters()[0]).toBe("How alike your days are");
    await arrange();
    const up = screen.getByRole("button", { name: "Move Your sleep balance up" });
    await userEvent.click(up);
    expect(document.activeElement).toBe(up);
    await userEvent.click(up);
    expect(screen.getByRole("status").textContent).toBe("Your sleep balance is now 4 of 9.");
    await userEvent.click(up);
    await done();
    expect(chapters()[0]).toBe("Your sleep balance");

    view.unmount();
    show();
    expect(chapters()[0]).toBe("Your sleep balance");
    await userEvent.click(restore() as HTMLElement);
    expect(chapters()[0]).toBe("How alike your days are");
    expect(localStorage).toHaveLength(0);
    expect(restore()).toBeNull();
  });

  it("goes back to the original order while arranging too", async () => {
    show();
    await arrange();
    expect((restore() as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Move Your bird up" }));
    await userEvent.click(restore() as HTMLElement);
    await done();
    expect(chapters()[0]).toBe("How alike your days are");
    expect(chapters()[2]).toBe("Your bird");
  });

  it("follows a finger", async () => {
    show();
    await arrange();
    const list = screen.getByRole("list");
    list.getBoundingClientRect = () => new DOMRect(0, 0, 300, 900);
    const handle = within(list).getByText("Wheel of nights");
    fireEvent.pointerMove(list, { clientY: 650 });
    expect(within(list).getAllByRole("listitem")[0]?.textContent).toBe("Wheel of nights");
    fireEvent.pointerDown(handle, { clientY: 50 });
    fireEvent.pointerMove(list, { clientY: 250 });
    fireEvent.pointerUp(list);
    fireEvent.pointerMove(list, { clientY: 650 });
    expect(within(list).getAllByRole("listitem")[2]?.textContent).toBe("Wheel of nights");
  });

  it("survives anything found in the storage", () => {
    const all = ["a", "b", "c"] as const;
    expect(complete(null, all)).toEqual(["a", "b", "c"]);
    expect(complete({ a: 1 }, all)).toEqual(["a", "b", "c"]);
    expect(complete(["c", "gone", "a", "c"], all)).toEqual(["c", "a", "b"]);
    expect(complete(["c", "b"], all)).toEqual(["a", "c", "b"]);
    localStorage.setItem("strapsight.year", "{broken");
    show();
    expect(chapters()[0]).toBe("How alike your days are");
  });

  it("moves an item to a position", () => {
    expect(move(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(move(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });
});
