"use server";

import { redirect } from "next/navigation";
import { collections } from "@/lib/collections";
import { errorMessage, type ActionState } from "@/lib/actions";
import { isDbConfigured } from "@/lib/env";
import { verifyPassword } from "@/lib/password";
import { loginSchema, parseForm } from "@/lib/validation";
import { ensureBootstrap } from "@/server/bootstrap";
import { limitMessage, requestKey } from "@/server/rate-limit";
import { createSession, destroySession } from "@/server/session";

function safeNext(value: string | null): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  return value;
}

export async function loginAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    if (!isDbConfigured()) {
      return {
        error:
          "Database is not configured. Set MONGODB_URI in .env.local (see .env.example).",
      };
    }

    const input = parseForm(loginSchema, formData);
    const next = safeNext(input.next);
    const email = input.email;
    const password = input.password;

    const limited = await limitMessage([
      { key: await requestKey("login-ip"), limit: 20, windowSeconds: 300 },
      { key: `login-email:${email}`, limit: 10, windowSeconds: 300 },
    ]);
    if (limited) return { error: limited };

    await ensureBootstrap();

    const { users } = await collections();
    const user = await users.findOne({ email });

    // Same generic error for unknown user and bad password.
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return { error: "Invalid email or password." };
    }
    if (user.status !== "active") {
      return { error: "This account has been disabled. Contact your administrator." };
    }

    await createSession(user._id);

    const destination =
      next ?? (user.role === "master_admin" ? "/master-admin" : "/business");
    redirect(destination);
  } catch (error) {
    if (isRedirect(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/");
}

function isRedirect(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}
