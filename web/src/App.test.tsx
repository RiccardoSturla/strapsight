import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { server } from "./api";
import type { Backend } from "./backend";
import { makeReport } from "./fixture";

const requests: { path: string; body: unknown }[] = [];
let answer: unknown;
let status = 200;
let mode = "demo";

beforeEach(() => {
  requests.length = 0;
  answer = makeReport();
  status = 200;
  mode = "demo";
  location.hash = "#sleep";
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (path === "/api/config") return Response.json({ mode, max_upload_bytes: 1000 });
    requests.push({
      path,
      body: init?.body instanceof FormData ? init.body : JSON.parse(String(init?.body)),
    });
    return Response.json(answer, { status });
  });
});

const open = (name: string) => userEvent.click(screen.getByRole("link", { name }));

it("shows one bar per night and every metric with its range", async () => {
  const { container } = render(<App backend={server} />);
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
  const { container } = render(<App backend={server} />);
  await userEvent.click(await screen.findByRole("tab", { name: /jet lag/ }));

  expect(container.querySelectorAll(".actogram path.free")).toHaveLength(4);
  expect(container.querySelectorAll(".actogram circle.work")).toHaveLength(15);
  expect(container.querySelector(".actogram")?.textContent).toContain("Free");
  expect(container.querySelectorAll(".actogram .marked")).toHaveLength(6 + 1); // free days, one gap
});

it("changes the target without asking the server again", async () => {
  render(<App backend={server} />);
  await userEvent.click(await screen.findByRole("tab", { name: /debt/ }));
  await userEvent.click(screen.getByRole("button", { name: "7 h" }));

  expect(screen.getByRole("tab", { name: /debt/ }).textContent).toContain("7 h extra");
  expect(requests).toHaveLength(1);
});

it("reads nights with the arrow keys", async () => {
  render(<App backend={server} />);
  const chart = await screen.findByRole("slider");
  chart.focus();
  await userEvent.keyboard("{ArrowRight}{ArrowLeft}");

  expect(chart.getAttribute("aria-valuetext")).toBe(
    "Saturday 20 September: 23:30 to 07:00. Away from home.",
  );
});

it("keeps the touched point selected until something else is touched", async () => {
  const { container } = render(<App backend={server} />);
  const touch = { pointerType: "touch", clientX: 600, clientY: 100 };
  const nights = await screen.findByRole("slider");
  const trend = container.querySelector(".plot svg") as Element;

  for (const chart of [nights, trend]) {
    fireEvent.pointerDown(chart, touch);
    fireEvent.pointerUp(chart, touch);
    fireEvent.pointerLeave(chart, touch);
    expect(container.querySelectorAll(".tooltip")).toHaveLength(1);
  }
  fireEvent.pointerDown(document.body, touch);
  expect(container.querySelector(".tooltip")).toBeNull();

  fireEvent.pointerDown(nights, touch);
  fireEvent.pointerCancel(nights, touch); // the finger started to scroll
  expect(container.querySelector(".tooltip")).toBeNull();
});

it("follows the mouse and lets go when it leaves", async () => {
  const { container } = render(<App backend={server} />);
  const nights = await screen.findByRole("slider");
  fireEvent.pointerMove(nights, { pointerType: "mouse", clientX: 600 });
  expect(container.querySelector(".tooltip")).toBeTruthy();
  fireEvent.pointerLeave(nights, { pointerType: "mouse" });
  expect(container.querySelector(".tooltip")).toBeNull();
});

it("explains a result that cannot be calculated", async () => {
  const reason = "5 of 8 nights before free days needed";
  answer = makeReport({ social_jet_lag: { status: "not_calculable", reason } });
  render(<App backend={server} />);
  const tab = await screen.findByRole("tab", { name: /jet lag/ });
  expect(tab.textContent).toContain("Not calculable");
  await userEvent.click(tab);

  expect(screen.getByRole("tabpanel").textContent).toContain(reason);
});

it("sends the settings and keeps the report if they are refused", async () => {
  render(<App backend={server} />);
  await screen.findByRole("tab", { name: /debt/ });
  await userEvent.click(screen.getByRole("button", { name: "Settings" }));
  const dialog = within(screen.getByRole("dialog"));
  await userEvent.click(dialog.getByLabelText("Fri"));
  await userEvent.selectOptions(dialog.getByLabelText(/Sleep target/), "7 h 30 min");
  await userEvent.type(dialog.getByLabelText(/Your age/), "40");
  answer = { detail: "last_day: the period ends before it starts" };
  status = 422;
  await userEvent.click(dialog.getByRole("button", { name: "Update the report" }));

  expect((await screen.findByRole("alert")).textContent).toContain(
    "the period ends before it starts",
  );
  expect(screen.getByRole("tab", { name: /debt/ })).toBeTruthy();
  expect(requests[1]?.body).toEqual({
    free_weekdays: [5, 6, 4],
    holidays: [],
    sleep_target: 7.5,
    age: 40,
    first_day: null,
    last_day: null,
  });
});

it("shows the heart rate rhythm, and the reason when workouts leave too few days", async () => {
  render(<App backend={server} />);
  await screen.findByRole("tab", { name: /debt/ });
  await open("Heart rate");
  await screen.findByText("Explained by the wave");
  expect(screen.getByRole("main").textContent).toContain("77%");
  expect(screen.getByRole("main").textContent).toContain("Between 23:30 and 00:42");

  await userEvent.click(screen.getByRole("button", { name: "With workouts" }));
  expect(screen.getByRole("main").textContent).toContain("3 of 14 days needed");
});

it("says which days are incomplete and why", async () => {
  render(<App backend={server} />);
  await screen.findByRole("tab", { name: /debt/ });
  await open("Data quality");
  await screen.findByRole("heading", { name: "20 of 21 days have enough data" });
  expect(screen.getByRole("row", { name: /4 Sept 2025 12 h strap charging/ })).toBeTruthy();
  expect(screen.getAllByRole("row", { name: /home/ })).toHaveLength(1);
  expect(screen.getByRole("row", { name: /2 5 h 30 min behind home/ })).toBeTruthy();
});

it("has no place to choose a file in the demo", async () => {
  location.hash = "#export";
  const { container } = render(<App backend={server} />);
  await screen.findByText(/cannot receive files/);
  expect(container.querySelector("input[type=file]")).toBeNull();
});

describe("Python in the browser", () => {
  beforeEach(() => {
    location.hash = "";
  });

  const backend = (ready: Promise<unknown>): Backend => ({
    inBrowser: true,
    config: async () => ({ mode: "private", max_upload_bytes: 1000 }),
    ready: () => ready,
    demo: async () => makeReport(),
    analyse: async () => makeReport(),
  });

  it("says that it is getting ready, and never mentions a computer", async () => {
    let start = () => {};
    const ready = new Promise<void>((resolve) => {
      start = resolve;
    });
    const { container } = render(<App backend={backend(ready)} />);
    await screen.findByLabelText("ZIP file");
    expect(screen.getByRole("status").textContent).toContain("Getting Python ready");

    start();
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(container.textContent).toContain("The file stays on this device");
    expect(container.textContent).not.toContain("computer");
    await open("Methods");
    await screen.findByText(/never sent anywhere/);
    expect(container.textContent).not.toContain("computer");
  });

  it("explains that Python could not start", async () => {
    render(<App backend={backend(Promise.reject(new Error("Python stopped")))} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Python stopped");
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("private mode", () => {
  const file = new File(["zip"], "1234567_1700000000000.zip");

  beforeEach(() => {
    mode = "private";
    location.hash = "";
  });

  /** jsdom does not count a chosen file as an answer to a required field, so the click is skipped. */
  const send = () =>
    fireEvent.submit(
      screen.getByRole("button", { name: "Analyse the export" }).closest("form") as HTMLFormElement,
    );

  async function upload() {
    const view = render(<App backend={server} />);
    await userEvent.upload(await screen.findByLabelText("ZIP file"), file);
    await userEvent.type(screen.getByLabelText(/ZIP password/), "secret");
    await userEvent.click(screen.getByLabelText("Fri"));
    send();
    return view;
  }

  it("starts from the file, then shows its report", async () => {
    await upload();
    await screen.findByRole("heading", { name: "Your nights move later on free days" });

    expect(requests).toHaveLength(1);
    const { path, body } = requests[0] as { path: string; body: FormData };
    expect(path).toBe("/api/analyses");
    expect((body.get("file") as File).name).toBe("export.zip");
    expect(body.get("password")).toBe("secret");
    expect(JSON.parse(String(body.get("settings"))).free_weekdays).toEqual([5, 6, 4]);
    expect(screen.getByText(/It stays on this computer/)).toBeTruthy();
  });

  it("sends the same file again when a setting changes, and forgets it when closed", async () => {
    await upload();
    await screen.findByRole("heading", { name: "Your nights move later on free days" });
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("button", { name: "Update the report" }));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect((requests[1]?.body as FormData | undefined)?.get("password")).toBe("secret");

    await userEvent.click(await screen.findByRole("button", { name: "Close it" }));
    expect(screen.queryByText(/It stays on this computer/)).toBeNull();
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>(/ZIP password/).value).toBe("");
  });

  it("stays on the form when the file cannot be read", async () => {
    render(<App backend={server} />);
    await userEvent.upload(await screen.findByLabelText("ZIP file"), file);
    answer = { detail: "The ZIP is protected: the password is missing or wrong." };
    status = 400;
    send();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "password is missing or wrong",
    );
    expect(screen.getByText(file.name)).toBeTruthy();
  });

  it("refuses a file that is too large before sending it", async () => {
    render(<App backend={server} />);
    const input = await screen.findByLabelText("ZIP file");
    await userEvent.upload(input, new File(["x".repeat(1001)], "large.zip"));
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Analyse the export" });
    expect(button.disabled).toBe(true);
    expect(requests).toHaveLength(0);
  });
});
