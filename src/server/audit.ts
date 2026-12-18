import "server-only";

import type { ClientSession } from "mongodb";
import { collections, newId } from "@/lib/collections";
import type { UserRole } from "@/lib/types";

export async function recordAudit(input: {
  businessId?: string;
  actorUserId: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  meta?: Record<string, unknown>;
  session?: ClientSession;
}): Promise<void> {
  const { session, ...event } = input;
  const { audit } = await collections();
  await audit.insertOne(
    {
      _id: await newId(),
      ...event,
      createdAt: new Date(),
    },
    { session },
  );
}
