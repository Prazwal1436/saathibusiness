import { describe, expect, it } from "vitest";
import { memberAccessSchema, parseForm } from "./validation";

describe("parseForm", () => {
  it("collects repeated checkbox fields and drops unknown permissions", () => {
    const form = new FormData();
    form.set("businessId", "business-1");
    form.set("membershipId", "membership-1");
    form.append("permissions", "sales");
    form.append("permissions", "not-a-permission");
    form.append("branchIds", "branch-a");
    form.set("allBranches", "");

    const parsed = parseForm(memberAccessSchema, form);
    expect(parsed.permissions).toEqual(["sales"]);
    expect(parsed.branchIds).toEqual(["branch-a"]);
    expect(parsed.allBranches).toBe(false);
  });

  it("surfaces the first schema issue as a readable error", () => {
    const form = new FormData();
    form.set("businessId", "business-1");
    form.set("membershipId", "membership-1");

    expect(() => parseForm(memberAccessSchema, form)).not.toThrow();

    const invalid = new FormData();
    expect(() => parseForm(memberAccessSchema, invalid)).toThrow();
  });
});
