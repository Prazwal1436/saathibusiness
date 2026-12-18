import "server-only";

import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { collections, newId } from "@/lib/collections";
import { isDbConfigured, SESSION_COOKIE } from "@/lib/env";
import { hashPassword } from "@/lib/password";
import { provisionTrialWorkspace } from "@/server/onboarding";
import type { OAuthProfile } from "@/server/oauth";
import { createSessionToken, sessionCookieOptions } from "@/server/session";

function failure(origin: string, message: string): NextResponse {
  const url = new URL("/login", origin);
  url.searchParams.set("error", message);
  return NextResponse.redirect(url);
}

/**
 * Turns a verified social profile into a signed-in session. New accounts get
 * their own workspace with the same 7-day trial as email registration, so no
 * admin approval is needed. Existing accounts (matched by provider subject or
 * verified email) are simply linked and signed in.
 */
export async function finishOAuthSignIn(
  profile: OAuthProfile,
  origin: string,
  next?: string,
): Promise<NextResponse> {
  if (!isDbConfigured()) {
    return failure(
      origin,
      "Sign-in is not available yet because the database is not configured.",
    );
  }

  const { users } = await collections();
  let user =
    profile.provider === "google"
      ? await users.findOne({ "oauth.google": profile.subject })
      : await users.findOne({ "oauth.apple": profile.subject });

  if (!user && profile.email) {
    user = await users.findOne({ email: profile.email.toLowerCase() });
  }

  if (!user) {
    if (!profile.email) {
      return failure(
        origin,
        "Your sign-in provider did not share an email address, so we could not create an account.",
      );
    }

    const email = profile.email.toLowerCase();
    const name = ((profile.name ?? "").trim() || email.split("@")[0]).slice(0, 80);
    const now = new Date();
    const userId = await newId();

    await users.insertOne({
      _id: userId,
      name,
      email,
      // Social accounts sign in through the provider, not a password.
      passwordHash: await hashPassword(randomBytes(32).toString("hex")),
      role: "business_admin",
      status: "active",
      provider: profile.provider,
      avatarUrl: profile.avatarUrl ?? undefined,
      oauth: { [profile.provider]: profile.subject },
      createdAt: now,
      updatedAt: now,
    });

    await provisionTrialWorkspace({
      userId,
      contactName: name,
      email,
      businessName: `${name}'s Business`.slice(0, 80),
    });

    user = await users.findOne({ _id: userId });
  } else {
    if (user.status !== "active") {
      return failure(origin, "This account has been disabled. Contact your administrator.");
    }

    const patch: Record<string, unknown> = {};
    if (!user.oauth?.[profile.provider]) {
      patch[`oauth.${profile.provider}`] = profile.subject;
    }
    if (!user.provider) patch.provider = profile.provider;
    if (!user.avatarUrl && profile.avatarUrl) patch.avatarUrl = profile.avatarUrl;
    if (Object.keys(patch).length > 0) {
      await users.updateOne(
        { _id: user._id },
        { $set: { ...patch, updatedAt: new Date() } },
      );
    }
  }

  if (!user) {
    return failure(origin, "Could not create your account. Please try again.");
  }

  const { token, expiresAt } = await createSessionToken(user._id);
  const safeNext =
    next && next !== "/register" && next !== "/login" ? next : undefined;
  const destination =
    safeNext ?? (user.role === "master_admin" ? "/master-admin" : "/business");

  const response = NextResponse.redirect(new URL(destination, origin));
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
  return response;
}
