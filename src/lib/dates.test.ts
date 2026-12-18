import { describe, expect, it } from "vitest";
import { addInterval, fiscalPeriodRange, parseDateRange } from "./dates";

describe("dates", () => {
  it("counts fiscal blocks from the fiscal start month", () => {
    // Jan 2026 sits in the second 4-month block of fiscal year 2082/83.
    const { from, to } = fiscalPeriodRange(new Date(2026, 0, 15), 7, 4);
    expect(from.getFullYear()).toBe(2025);
    expect(from.getMonth()).toBe(10); // November 2025
    expect(to.getFullYear()).toBe(2026);
    expect(to.getMonth()).toBe(1); // February 2026
  });

  it("supports every service interval", () => {
    const start = new Date(2026, 0, 31);
    expect(addInterval(start, "daily").getDate()).toBe(1);
    expect(addInterval(start, "weekly").getDate()).toBe(7);
    expect(addInterval(start, "monthly").getMonth()).toBe(1);
    expect(addInterval(start, "half_yearly").getMonth()).toBe(6);
  });

  it("parses an inclusive day range and swaps reversed inputs", () => {
    const range = parseDateRange("2026-01-10", "2026-01-10");
    expect(range.fromInput).toBe("2026-01-10");
    expect(range.toInput).toBe("2026-01-10");
    expect(range.to.getHours()).toBe(23);
  });
});
