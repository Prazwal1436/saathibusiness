import "server-only";

import { cache } from "react";
import { collections, newId } from "@/lib/collections";
import { isDbConfigured, readEnv } from "@/lib/env";
import { hashPassword } from "@/lib/password";

/**
 * Creates the platform master admin from environment variables on first use.
 * The existing password is never overwritten by a later env change.
 */
export const ensureBootstrap = cache(async (): Promise<void> => {
  if (!isDbConfigured()) return;

  const email = readEnv("MASTER_ADMIN_EMAIL")?.toLowerCase();
  const password = readEnv("MASTER_ADMIN_PASSWORD");
  const name = readEnv("MASTER_ADMIN_NAME") ?? "Master Admin";
  if (!email || !password) return;

  const { users } = await collections();
  const existing = await users.findOne({ email });

  if (!existing) {
    const now = new Date();
    await users.insertOne({
      _id: await newId(),
      name,
      email,
      passwordHash: await hashPassword(password),
      role: "master_admin",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    return;
  }

  if (existing.role !== "master_admin" || existing.status !== "active") {
    await users.updateOne(
      { _id: existing._id },
      { $set: { role: "master_admin", status: "active", updatedAt: new Date() } },
    );
  }
});
