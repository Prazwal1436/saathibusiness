import "server-only";

import { NextResponse } from "next/server";
import { collections } from "@/lib/collections";
import { toPaisa } from "@/lib/money";
import { hasPermission } from "@/lib/permissions";
import type {
  BusinessDoc,
  MembershipDoc,
  PermissionKey,
} from "@/lib/types";
import type { RawLine } from "./documents";
import { getSessionUser, type SessionUser } from "./session";
import { listBusinessesForUser } from "./tenancy";

/**
 * Shared plumbing for the JSON API under /api/v1 that native clients (the
 * Flutter app) use. Every handler reuses the same tenant checks as the web
 * actions: the business comes from the membership collection, never from the
 * request body.
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function json<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ data }, { status });
}

export function fail(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

/** Runs a handler and turns thrown errors into a consistent JSON envelope. */
export async function handle(
  fn: () => Promise<NextResponse>,
): Promise<NextResponse> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    const message =
      error instanceof Error ? error.message : "Something went wrong. Please try again.";
    return fail(message, 400);
  }
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function str(
  input: Record<string, unknown>,
  key: string,
  fallback = "",
): string {
  const value = input[key];
  if (value === null || value === undefined) return fallback;
  return String(value).trim();
}

export function num(
  input: Record<string, unknown>,
  key: string,
  fallback = 0,
): number {
  const value = input[key];
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function bool(
  input: Record<string, unknown>,
  key: string,
  fallback = false,
): boolean {
  const value = input[key];
  if (value === null || value === undefined) return fallback;
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "on" || value === 1 || value === "1") return true;
  if (value === "false" || value === "off" || value === 0 || value === "0") return false;
  return fallback;
}

/** Clamps a list request's limit so one call can never load everything. */
export function pagination(
  url: URL,
  defaults: { limit?: number; maxLimit?: number } = {},
): { limit: number; offset: number } {
  const max = defaults.maxLimit ?? 200;
  const limit = Math.min(
    Math.max(1, Number(url.searchParams.get("limit") ?? defaults.limit ?? 50) || 50),
    max,
  );
  const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0);
  return { limit, offset };
}

/** Escapes user input used inside a case-insensitive Mongo regex. */
export function likePattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Normalizes document lines sent by a native client. Prices and discounts
 * arrive as rupee amounts (like the web forms) and are stored as paisa.
 */
export function parseApiLines(body: Record<string, unknown>): RawLine[] {
  const raw = Array.isArray(body.lines) ? body.lines : [];
  const lines: RawLine[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const line = entry as Record<string, unknown>;
    const qty = num(line, "qty");
    if (!Number.isFinite(qty) || qty <= 0) continue;
    lines.push({
      productId: str(line, "productId"),
      name: str(line, "name"),
      qty,
      unitPrice: toPaisa(str(line, "unitPrice")),
      taxRate: Math.max(0, Math.min(100, num(line, "taxRate"))),
      discount: Math.max(0, toPaisa(str(line, "discount"))),
    });
  }
  return lines;
}

export async function requireApiUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "Sign in to continue.");
  return user;
}

export interface ApiBusinessContext {
  user: SessionUser;
  business: BusinessDoc;
  membership: MembershipDoc;
}

export async function requireApiBusiness(
  businessId: string,
): Promise<ApiBusinessContext> {
  const user = await requireApiUser();
  const { businesses, memberships } = await collections();
  const membership = await memberships.findOne({
    userId: user._id,
    businessId,
  });
  if (!membership) throw new ApiError(404, "Business not found.");
  const business = await businesses.findOne({ _id: businessId });
  if (!business) throw new ApiError(404, "Business not found.");
  return { user, business, membership };
}

export function requirePermission(
  membership: Pick<MembershipDoc, "role" | "permissions">,
  permission: PermissionKey,
  message = "You do not have permission to do that.",
): void {
  if (!hasPermission(membership, permission)) {
    throw new ApiError(403, message);
  }
}

/** Session user plus every business they belong to, with plan details. */
export async function mePayload(user: SessionUser) {
  const businesses = await listBusinessesForUser(user._id);
  return {
    user,
    businesses: businesses.map((row) => ({
      business: row.business,
      membership: row.membership,
      subscription: row.subscription,
      plan: row.plan,
    })),
  };
}
