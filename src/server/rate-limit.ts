import "server-only";

import { headers } from "next/headers";
import { collections } from "@/lib/collections";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Fixed-window limiter backed by MongoDB. The TTL index removes old buckets,
 * so no Redis is required for basic abuse protection (Redis/BullMQ remains the
 * production option for heavier background work).
 */
export async function checkRateLimit(input: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<RateLimitResult> {
  const { rateLimits } = await collections();
  const windowMs = input.windowSeconds * 1000;
  const bucket = Math.floor(Date.now() / windowMs);
  const id = `${input.key}:${bucket}`;
  const expiresAt = new Date((bucket + 1) * windowMs);

  const doc = await rateLimits.findOneAndUpdate(
    { _id: id },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
    { upsert: true, returnDocument: "after" },
  );
  const count = doc?.count ?? 1;

  return {
    allowed: count <= input.limit,
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((expiresAt.getTime() - Date.now()) / 1000),
    ),
  };
}

/** Best-effort client key from proxy headers. */
export async function requestKey(prefix: string): Promise<string> {
  const headerStore = await headers();
  const forwarded = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || headerStore.get("x-real-ip") || "unknown";
  return `${prefix}:${ip}`;
}

/** Checks all limits and returns a user-facing message when one is exceeded. */
export async function limitMessage(
  checks: { key: string; limit: number; windowSeconds: number }[],
): Promise<string | null> {
  for (const check of checks) {
    const result = await checkRateLimit(check);
    if (!result.allowed) {
      const minutes = Math.max(1, Math.ceil(result.retryAfterSeconds / 60));
      return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
    }
  }
  return null;
}
