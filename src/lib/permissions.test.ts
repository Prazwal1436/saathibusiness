import { describe, expect, it } from "vitest";
import { canAccessBranch, hasPermission } from "./permissions";

describe("permissions", () => {
  it("uses role defaults when there is no override", () => {
    expect(hasPermission({ role: "owner" }, "settings")).toBe(true);
    expect(hasPermission({ role: "admin" }, "financials")).toBe(true);
    expect(hasPermission({ role: "staff" }, "team")).toBe(false);
    expect(hasPermission({ role: "accountant" }, "accounting")).toBe(true);
    expect(hasPermission({ role: "accountant" }, "sales")).toBe(false);
  });

  it("lets an explicit override replace the defaults", () => {
    expect(hasPermission({ role: "staff", permissions: ["team"] }, "team")).toBe(true);
    expect(hasPermission({ role: "owner", permissions: [] }, "settings")).toBe(false);
  });

  it("treats an empty branch list as all branches", () => {
    expect(canAccessBranch({}, "branch-a")).toBe(true);
    expect(canAccessBranch({ branchIds: [] }, "branch-a")).toBe(true);
    expect(canAccessBranch({ branchIds: ["branch-a"] }, "branch-b")).toBe(false);
    expect(canAccessBranch({ branchIds: ["branch-a"] }, "branch-a")).toBe(true);
  });
});
