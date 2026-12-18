import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import { collections } from "@/lib/collections";
import { SESSION_COOKIE, SESSION_TTL_DAYS } from "@/lib/env";
import type { UserDoc } from "@/lib/types";

export type SessionUser = Pick<
  UserDoc,
  "_id" | "name" | "email" | "role" | "status"
>;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface SessionCookie {
  token: string;
  expiresAt: Date;
}

/** Creates a persisted session and returns its cookie token. */
export async function createSessionToken(userId: string): Promise<SessionCookie> {
  const { sessions } = await collections();
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await sessions.insertOne({
    _id: randomBytes(12).toString("hex"),
    tokenHash: hashToken(token),
    userId,
    expiresAt,
    createdAt: new Date(),
  });

  return { token, expiresAt };
}

export function sessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  };
}

export async function createSession(userId: string): Promise<void> {
  const { token, expiresAt } = await createSessionToken(userId);

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    const { sessions } = await collections();
    await sessions.deleteOne({ tokenHash: hashToken(token) });
  }
  cookieStore.delete(SESSION_COOKIE);
}

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const { sessions, users } = await collections();
  const session = await sessions.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  });
  if (!session) return null;

  const user = await users.findOne({ _id: session.userId, status: "active" });
  if (!user) return null;

  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
  };
});
