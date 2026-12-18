import type { MembershipRole, PermissionKey } from "./types";

export const PERMISSIONS: { key: PermissionKey; label: string; hint: string }[] = [
  { key: "sales", label: "Sales & POS", hint: "Create invoices and take payments" },
  { key: "purchases", label: "Purchases", hint: "Record supplier bills and returns" },
  { key: "inventory", label: "Inventory", hint: "Products, stock adjustments and transfers" },
  { key: "accounting", label: "Accounting", hint: "Journals, ledgers and reconciliations" },
  { key: "payroll", label: "Payroll", hint: "Staff salary records and payouts" },
  { key: "financials", label: "Confidential financials", hint: "Profit, margins and owner-level reports" },
  { key: "team", label: "Team & access", hint: "Invite, remove and change member access" },
  { key: "settings", label: "Business settings", hint: "Profile, branches and business configuration" },
];

export const PERMISSION_KEYS: PermissionKey[] = PERMISSIONS.map((item) => item.key);

const ALL: PermissionKey[] = [...PERMISSION_KEYS];

/** Defaults used when a membership has no explicit permission override. */
export const ROLE_DEFAULT_PERMISSIONS: Record<MembershipRole, PermissionKey[]> = {
  owner: ALL,
  admin: ["sales", "purchases", "inventory", "accounting", "financials", "team", "settings"],
  staff: ["sales", "inventory"],
  accountant: ["accounting"],
};

export function isPermissionKey(value: string): value is PermissionKey {
  return (PERMISSION_KEYS as string[]).includes(value);
}

export function effectivePermissions(membership: {
  role: MembershipRole;
  permissions?: PermissionKey[];
}): PermissionKey[] {
  return membership.permissions ?? ROLE_DEFAULT_PERMISSIONS[membership.role];
}

export function hasPermission(
  membership: { role: MembershipRole; permissions?: PermissionKey[] },
  permission: PermissionKey,
): boolean {
  return effectivePermissions(membership).includes(permission);
}

/**
 * Branch scope check: a missing/empty branchIds list means the whole business.
 * The caller must still have checked that the branch belongs to the business.
 */
export function canAccessBranch(
  membership: { branchIds?: string[] },
  branchId: string,
): boolean {
  if (!membership.branchIds || membership.branchIds.length === 0) return true;
  return membership.branchIds.includes(branchId);
}
