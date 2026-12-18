import { describe, expect, it } from "vitest";
import { translate } from "./i18n";

describe("i18n", () => {
  it("translates known navigation labels", () => {
    expect(translate("np", "Sales & invoices")).toBe("बिक्री र बिल");
    expect(translate("np", "Settings")).toBe("सेटिङ");
  });

  it("falls back to English for unknown labels", () => {
    expect(translate("np", "Not translated yet")).toBe("Not translated yet");
    expect(translate("en", "Sales & invoices")).toBe("Sales & invoices");
  });
});
