import { describe, expect, it } from "vitest";
import { percentOf, toPaisa } from "./money";

describe("money", () => {
  it("converts rupees to exact integer paisa", () => {
    expect(toPaisa("1,234.56")).toBe(123456);
    expect(toPaisa(100)).toBe(10000);
    expect(toPaisa("")).toBe(0);
    expect(toPaisa("रु 99.50")).toBe(9950);
  });

  it("rejects invalid amounts instead of silently posting zero", () => {
    expect(() => toPaisa("abc")).toThrow();
  });

  it("rounds percentages to the nearest paisa", () => {
    expect(percentOf(999, 13)).toBe(130);
    expect(percentOf(10000, 13)).toBe(1300);
  });
});
