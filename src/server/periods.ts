import "server-only";

import type { ClientSession } from "mongodb";
import { collections, newId } from "@/lib/collections";
import type { AccountingPeriodDoc, UserRole } from "@/lib/types";
import { recordAudit } from "@/server/audit";

/**
 * Guards every journal post. A date inside a closed period cannot be posted
 * again until an authorized user reopens the period with a reason.
 */
export async function assertPeriodOpen(
  businessId: string,
  date: Date,
  session?: ClientSession,
): Promise<void> {
  const { accountingPeriods } = await collections();
  const closed = await accountingPeriods.findOne(
    {
      businessId,
      status: "closed",
      fromDate: { $lte: date },
      toDate: { $gte: date },
    },
    { session, projection: { label: 1 } },
  );
  if (closed) {
    throw new Error(
      `The accounting period “${closed.label}” is closed. Reopen it with a reason before posting on ${date.toISOString().slice(0, 10)}.`,
    );
  }
}

export async function closePeriod(input: {
  businessId: string;
  label: string;
  fromDate: Date;
  toDate: Date;
  userId: string;
  userRole: UserRole;
}): Promise<AccountingPeriodDoc> {
  if (input.toDate < input.fromDate) {
    throw new Error("The period end must be after the start.");
  }
  const { accountingPeriods } = await collections();
  const overlap = await accountingPeriods.findOne({
    businessId: input.businessId,
    status: "closed",
    fromDate: { $lte: input.toDate },
    toDate: { $gte: input.fromDate },
  });
  if (overlap) {
    throw new Error(`“${overlap.label}” already covers part of that range.`);
  }

  const now = new Date();
  const doc: AccountingPeriodDoc = {
    _id: await newId(),
    businessId: input.businessId,
    label: input.label,
    fromDate: input.fromDate,
    toDate: input.toDate,
    status: "closed",
    closedAt: now,
    closedBy: input.userId,
    reopenedAt: null,
    reopenedBy: "",
    reopenReason: "",
    createdAt: now,
  };
  await accountingPeriods.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "period.close",
    targetType: "accounting_period",
    targetId: doc._id,
    meta: { label: doc.label, from: input.fromDate, to: input.toDate },
  });

  return doc;
}

export async function reopenPeriod(input: {
  businessId: string;
  periodId: string;
  reason: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  if (!input.reason.trim()) {
    throw new Error("Enter a reason for reopening the period.");
  }
  const { accountingPeriods } = await collections();
  const period = await accountingPeriods.findOne({
    _id: input.periodId,
    businessId: input.businessId,
    status: "closed",
  });
  if (!period) throw new Error("Closed period not found.");

  const now = new Date();
  await accountingPeriods.updateOne(
    { _id: period._id, businessId: input.businessId },
    {
      $set: {
        status: "open",
        reopenedAt: now,
        reopenedBy: input.userId,
        reopenReason: input.reason,
      },
    },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "period.reopen",
    targetType: "accounting_period",
    targetId: period._id,
    meta: { label: period.label, reason: input.reason },
  });
}
