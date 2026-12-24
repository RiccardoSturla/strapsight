import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { server } from "./api";
import type { Backend } from "./backend";
import { makeReport } from "./fixture";
import type { Export } from "./pages/ExportPage";
import type { Kept } from "./shelf";
import type { Settings } from "./types";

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
  await userEvent.type(dialog.getByLabelText("Age"), "40");
  await userEvent.selectOptions(dialog.getByLabelText("Sex"), "Female");
  await userEvent.type(dialog.getByLabelText("Height, cm"), "178");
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
    sex: "female",
    height: 178,
    weight: null,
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

  describe("an export kept on the device", () => {
    let kept: Kept | null;
    let analyses: { settings: Settings; source: Export }[];
    const title = "Your nights move later on free days";
    const withShelf = (change: Partial<NonNullable<Backend["shelf"]>> = {}): Backend => ({
      ...backend(Promise.resolve()),
      analyse: async (settings, source) => {
        analyses.push({ settings, source });
        return makeReport();
      },
      shelf: {
        read: async () => kept,
        write: async (next) => {
          kept = next;
        },
        remove: async () => {
          kept = null;
        },
        condense: async () => new File(["tables"], "export.zip"),
        ...change,
      },
    });

    beforeEach(() => {
      kept = null;
      analyses = [];
    });

    async function open(used: Backend, keep: boolean) {
      const view = render(<App backend={used} />);
      await userEvent.upload(await screen.findByLabelText("ZIP file"), new File(["zip"], "1.zip"));
      await userEvent.type(screen.getByLabelText(/ZIP password/), "secret");
      if (keep) await userEvent.click(screen.getByLabelText(/Keep it on this device/));
      const button = screen.getByRole("button", { name: "Analyse the export" });
      fireEvent.submit(button.closest("form") as HTMLFormElement);
      return view;
    }

    it("is not kept unless somebody asks", async () => {
      await open(withShelf(), false);
      await screen.findByRole("heading", { name: title });
      expect(kept).toBeNull();
      await userEvent.click(screen.getByRole("link", { name: "Your export" }));
      expect(await screen.findByRole("button", { name: "Close it" })).toBeTruthy();
    });

    it("opens by itself the next time, with its settings and without the password", async () => {
      const view = await open(withShelf(), true);
      await screen.findByRole("heading", { name: title });
      await waitFor(() => expect(kept).not.toBeNull());
      expect(document.querySelector(".notice")).toBeNull();
      expect(kept?.file.size).toBe("tables".length);
      expect(JSON.stringify(kept)).not.toContain("secret");

      await userEvent.click(screen.getByRole("button", { name: "Settings" }));
      await userEvent.type(screen.getByLabelText("Age"), "40");
      await userEvent.click(screen.getByRole("button", { name: "Update the report" }));
      await waitFor(() => expect(kept?.settings.age).toBe(40));

      view.unmount();
      location.hash = "";
      render(<App backend={withShelf()} />);
      await screen.findByRole("heading", { name: title });
      await waitFor(() => expect(analyses).toHaveLength(3));
      expect(analyses[2]?.settings.age).toBe(40);
    });

    it("is calculated again if another version of the app saved it", async () => {
      await open(withShelf(), true);
      await waitFor(() => expect(kept).not.toBeNull());
      cleanup();
      if (kept) kept = { ...kept, report: null };
      location.hash = "";
      render(<App backend={withShelf()} />);
      await screen.findByRole("heading", { name: title });
      expect(analyses).toHaveLength(2);
      expect(screen.queryByText(/invented person/)).toBeNull();
    });

    it("is deleted on request", async () => {
      await open(withShelf(), true);
      await screen.findByRole("heading", { name: title });
      await userEvent.click(screen.getByRole("link", { name: "Your export" }));
      await userEvent.click(await screen.findByRole("button", { name: /^Delete it/ }));
      expect(kept).toBeNull();
      await screen.findByRole("heading", { name: "Open your Zepp export" });
      expect(screen.queryByText(/saved on this device/)).toBeNull();
    });

    it("says when the browser cannot save or delete it", async () => {
      const refuse = () => Promise.reject(new Error("quota"));
      const view = await open(withShelf({ write: refuse }), true);
      await screen.findByRole("heading", { name: title });
      expect((await screen.findByRole("alert")).textContent).toContain("could not save");
      await userEvent.click(screen.getByRole("link", { name: "Your export" }));
      expect(screen.queryByText(/is saved on this device/)).toBeNull();
      view.unmount();

      location.hash = "";
      await open(withShelf({ remove: refuse }), true);
      await screen.findByRole("heading", { name: title });
      await userEvent.click(screen.getByRole("link", { name: "Your export" }));
      await userEvent.click(await screen.findByRole("button", { name: /^Delete it/ }));
      expect((await screen.findByRole("alert")).textContent).toContain("could not delete");
      expect(screen.getByRole("button", { name: /^Delete it/ })).toBeTruthy();
    });

    it("explains a wrong password", async () => {
      const wrong = async () => Promise.reject(new Error("The password is wrong."));
      await open(withShelf({ condense: wrong }), true);
      expect((await screen.findByRole("alert")).textContent).toContain("password is wrong");
      expect(kept).toBeNull();
    });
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
    expect(screen.queryByText(/invented person/)).toBeNull();
  });

  it("sends the same file again when a setting changes, and forgets it when closed", async () => {
    await upload();
    await screen.findByRole("heading", { name: "Your nights move later on free days" });
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("button", { name: "Update the report" }));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect((requests[1]?.body as FormData | undefined)?.get("password")).toBe("secret");

    await open("Your export");
    await userEvent.click(await screen.findByRole("button", { name: "Close it" }));
    expect(screen.queryByText("Your export is open")).toBeNull();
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

  it("never offers to keep the file, because the server promises not to", async () => {
    render(<App backend={server} />);
    await screen.findByLabelText("ZIP file");
    expect(screen.queryByLabelText(/Keep it on this device/)).toBeNull();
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
