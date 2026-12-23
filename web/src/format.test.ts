import { describe, expect, it } from "vitest";
import {
  between,
  clock,
  duration,
  formatDate,
  monthStarts,
  signed,
  toTime,
  utcOffset,
} from "./format";

describe("times", () => {
  it("writes hours before and after midnight as clock times", () => {
    expect([-0.5, 0, 3.25, 23.999, 24].map(clock)).toEqual([
      "23:30",
      "00:00",
      "03:15",
      "00:00",
      "00:00",
    ]);
  });

  it("never writes 60 minutes", () => {
    expect([0.99999, 1, 1.0833, -1.5, 0.25].map(duration)).toEqual([
      "1 h",
      "1 h",
      "1 h 05 min",
      "1 h 30 min",
      "15 min",
    ]);
  });

  it("puts the direction into words", () => {
    expect(signed(1.25, "later", "earlier")).toBe("1 h 15 min later");
    expect(signed(-0.5, "later", "earlier")).toBe("30 min earlier");
    expect(signed(0.001, "later", "earlier")).toBe("0 min");
    expect(between(1, 1.5, "later", "earlier")).toBe("Between 1 h and 1 h 30 min");
    expect(between(-0.25, 0.5, "later", "earlier")).toBe("Between 15 min earlier and 30 min later");
  });
});

it("writes time zones with their minutes", () => {
  expect([0, 120, -210].map(utcOffset)).toEqual(["UTC+0", "UTC+2", "UTC−3:30"]);
});

describe("dates", () => {
  it("do not depend on the time zone of the browser", () => {
    expect(formatDate(toTime("2025-10-26"), "long")).toBe("26 October 2025");
  });

  it("lists month starts, but not one that would touch the edge", () => {
    const months = monthStarts(toTime("2025-08-04"), toTime("2025-11-03"));
    expect(months.map((month) => formatDate(month, "month"))).toEqual(["Sept", "Oct"]);
  });
});
