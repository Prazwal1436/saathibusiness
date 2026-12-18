import { describe, expect, it } from "vitest";
import { formatBsDate, nptDateParts, toNepaliDate } from "./nepali-date";

describe("nepali-date", () => {
  it("uses the Nepal calendar day rather than UTC", () => {
    // 19:00 UTC on the 18th is 00:45 NPT on the 19th.
    const parts = nptDateParts(new Date("2026-12-18T19:00:00Z"));
    expect(parts.day).toBe(19);
  });

  it("converts a known AD date into the right BS year", () => {
    const nd = toNepaliDate(new Date("2026-12-18T06:00:00Z"));
    expect(nd.getYear()).toBeGreaterThanOrEqual(2083);
    expect(nd.getYear()).toBeLessThanOrEqual(2084);
  });

  it("formats a BS date with Nepali digits", () => {
    const formatted = formatBsDate(new Date("2026-12-18T06:00:00Z"));
    expect(formatted).toMatch(/२०८३/);
  });
});
