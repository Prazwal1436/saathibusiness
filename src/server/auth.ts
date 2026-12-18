import "server-only";

import { io } from "next/cache";
import { redirect } from "next/navigation";
import { notFound } from "next/navigation";
import { cache } from "react";
import { collections } from "@/lib/collections";
import { canAccessBranch, hasPermission } from "@/lib/permissions";
import type {
  BranchDoc,
  BusinessDoc,
  MembershipDoc,
  PermissionKey,
} from "@/lib/types";
import { getSessionUser, type SessionUser } from "./session";

export async function requireUser(nextPath = "/business"): Promise<SessionUser> {
  // Auth reads request data (the session cookie) and the current time (session
  // expiry), so it must run at request time. `io()` suspends prerendering and
  // resolves immediately for real requests, which keeps everything below it
  // (session lookup, dashboard queries, ...) out of the static shell.
  await io();
  const user = await getSessionUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  return user;
}

export async function requireMasterAdmin(): Promise<SessionUser> {
  const user = await requireUser("/master-admin");
  if (user.role !== "master_admin") {
    redirect("/business");
  }
  return user;
}

export async function requireBusinessUser(): Promise<SessionUser> {
  const user = await requireUser("/business");
  if (user.role === "master_admin") {
    redirect("/master-admin");
  }
  return user;
}

export interface BusinessContext {
  user: SessionUser;
  business: BusinessDoc;
  membership: MembershipDoc;
}

export interface BranchContext extends BusinessContext {
  branch: BranchDoc;
}

/**
 * The single gate for every business-scoped page and action.
 * Access is decided from the membership collection on the server, never from
 * the URL or from client-supplied data. No membership => 404 (no data leak).
 */
export const requireBusinessAccess = cache(
  async (businessId: string): Promise<BusinessContext> => {
    const user = await requireBusinessUser();
    const { businesses, memberships } = await collections();

    const membership = await memberships.findOne({
      userId: user._id,
      businessId,
    });
    if (!membership) notFound();

    const business = await businesses.findOne({ _id: businessId });
    if (!business) notFound();

    return { user, business, membership };
  },
);

/**
 * Adds branch scoping on top of tenant scoping. The branch must belong to the
 * business and be within the member's branch list (no list = all branches).
 */
export const requireBranchAccess = cache(
  async (businessId: string, branchId: string): Promise<BranchContext> => {
    const context = await requireBusinessAccess(businessId);
    if (!canAccessBranch(context.membership, branchId)) notFound();

    const { branches } = await collections();
    const branch = await branches.findOne({
      _id: branchId,
      businessId,
      status: "active",
    });
    if (!branch) notFound();

    return { ...context, branch };
  },
);

export function hasBusinessPermission(
  membership: Pick<MembershipDoc, "role" | "permissions">,
  permission: PermissionKey,
): boolean {
  return hasPermission(membership, permission);
}

/** Throws (surfaced as an action error) when the member lacks a capability. */
export function assertBusinessPermission(
  membership: Pick<MembershipDoc, "role" | "permissions">,
  permission: PermissionKey,
): void {
  if (!hasBusinessPermission(membership, permission)) {
    throw new Error(
      "You do not have permission to do that in this business. Ask the owner to grant access.",
    );
  }
}

export function canManageBusiness(
  membership: Pick<MembershipDoc, "role" | "permissions">,
): boolean {
  return hasBusinessPermission(membership, "settings");
}

export function canManageTeam(
  membership: Pick<MembershipDoc, "role" | "permissions">,
): boolean {
  return hasBusinessPermission(membership, "team");
}

export function isOwner(role: MembershipDoc["role"]): boolean {
  return role === "owner";
}

/** Roles allowed to post operational documents (sales, purchases, orders). */
export function canPostDocuments(
  membership: Pick<MembershipDoc, "role" | "permissions">,
): boolean {
  return (
    hasBusinessPermission(membership, "sales") ||
    hasBusinessPermission(membership, "purchases")
  );
}

/** Roles allowed to maintain the product catalogue and stock. */
export function canManageInventory(
  membership: Pick<MembershipDoc, "role" | "permissions">,
): boolean {
  return hasBusinessPermission(membership, "inventory");
}

/** Roles allowed to record payments, expenses and review the books. */
export function canManageFinance(
  membership: Pick<MembershipDoc, "role" | "permissions">,
): boolean {
  return (
    hasBusinessPermission(membership, "accounting") ||
    hasBusinessPermission(membership, "financials")
  );
}

/** Roles allowed to change or close posted financial documents. */
export function canOverride(
  membership: Pick<MembershipDoc, "role" | "permissions">,
): boolean {
  return hasBusinessPermission(membership, "financials");
}
