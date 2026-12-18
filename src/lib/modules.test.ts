import { describe, expect, it } from "vitest";
import { hasModule, isOperatingModel, needsSetup, recommendedModules } from "./modules";

describe("modules", () => {
  it("treats a missing module list as fully enabled (legacy)", () => {
    expect(hasModule({}, "pos")).toBe(true);
    expect(hasModule({ modules: ["inventory"] }, "pos")).toBe(false);
    expect(hasModule({ modules: ["inventory"] }, "inventory")).toBe(true);
  });

  it("flags a business that has not finished onboarding", () => {
    expect(needsSetup({})).toBe(true);
    expect(needsSetup({ onboarding: { existingBusiness: false, completedAt: new Date() } })).toBe(false);
  });

  it("recommends the right modules for an operating model", () => {
    expect(recommendedModules("retail")).toContain("pos");
    expect(recommendedModules("rentals")).toContain("rentals");
    expect(isOperatingModel("manufacturing")).toBe(true);
    expect(isOperatingModel("not-a-model")).toBe(false);
  });
});
