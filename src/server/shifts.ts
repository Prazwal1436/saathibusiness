import "server-only";

import { collections, newId } from "@/lib/collections";
import type { CashierShiftDoc } from "@/lib/types";

async function resolveBranch(
  businessId: string,
  branchId: string | null,
): Promise<string | null> {
  if (branchId) return branchId;
  const { branches } = await collections();
  const main = await branches.findOne({ businessId, isMain: true });
  return main?._id ?? null;
}

export async function getOpenShift(
  businessId: string,
  userId: string,
): Promise<CashierShiftDoc | null> {
  const { cashierShifts } = await collections();
  return cashierShifts.findOne({
    businessId,
    cashierUserId: userId,
    status: "open",
  });
}

export async function listShifts(
  businessId: string,
  limit = 10,
): Promise<CashierShiftDoc[]> {
  const { cashierShifts } = await collections();
  return cashierShifts
    .find({ businessId })
    .sort({ openedAt: -1 })
    .limit(limit)
    .toArray();
}

export interface OpenShiftInput {
  businessId: string;
  branchId: string | null;
  userId: string;
  userName: string;
  openingFloat: number;
}

/** One open drawer per branch at a time. */
export async function openShift(
  input: OpenShiftInput,
): Promise<CashierShiftDoc> {
  if (input.openingFloat < 0) throw new Error("Opening float cannot be negative.");
  const { cashierShifts } = await collections();
  const branchId = await resolveBranch(input.businessId, input.branchId);

  const existing = await cashierShifts.findOne({
    businessId: input.businessId,
    branchId,
    status: "open",
  });
  if (existing) {
    throw new Error(
      existing.cashierUserId === input.userId
        ? "You already have an open shift. Close it first."
        : "Another cashier has an open shift on this drawer. Close it first.",
    );
  }

  const now = new Date();
  const doc: CashierShiftDoc = {
    _id: await newId(),
    businessId: input.businessId,
    branchId,
    cashierUserId: input.userId,
    cashierName: input.userName,
    status: "open",
    openedAt: now,
    openingFloat: input.openingFloat,
    closedAt: null,
    countedCash: null,
    expectedCash: null,
    variance: null,
    notes: "",
    createdAt: now,
    updatedAt: now,
  };
  await cashierShifts.insertOne(doc);
  return doc;
}

export interface CloseShiftInput {
  businessId: string;
  shiftId: string;
  userId: string;
  countedCash: number;
  notes: string;
}

/**
 * Expected cash = opening float + net cash-account movement during the shift.
 * That is derived from posted journals, so it includes sales, purchases,
 * payments, refunds and voids without anyone typing a summary.
 */
export async function closeShift(
  input: CloseShiftInput,
): Promise<CashierShiftDoc> {
  const { cashierShifts, journals } = await collections();
  const shift = await cashierShifts.findOne({
    _id: input.shiftId,
    businessId: input.businessId,
    status: "open",
  });
  if (!shift) throw new Error("Open shift not found.");
  if (shift.cashierUserId !== input.userId) {
    throw new Error("Only the cashier who opened this shift can close it.");
  }
  if (input.countedCash < 0) throw new Error("Counted cash cannot be negative.");

  const closedAt = new Date();
  const [cashRow] = await journals
    .aggregate<{ _id: null; debit: number; credit: number }>([
      {
        $match: {
          businessId: input.businessId,
          date: { $gte: shift.openedAt, $lte: closedAt },
        },
      },
      { $unwind: "$lines" },
      { $match: { "lines.accountCode": "1000" } },
      {
        $group: {
          _id: null,
          debit: { $sum: "$lines.debit" },
          credit: { $sum: "$lines.credit" },
        },
      },
    ])
    .toArray();

  const netCash = (cashRow?.debit ?? 0) - (cashRow?.credit ?? 0);
  const expectedCash = shift.openingFloat + netCash;
  const variance = input.countedCash - expectedCash;

  await cashierShifts.updateOne(
    { _id: shift._id, businessId: input.businessId },
    {
      $set: {
        status: "closed",
        closedAt,
        countedCash: input.countedCash,
        expectedCash,
        variance,
        notes: input.notes,
        updatedAt: closedAt,
      },
    },
  );

  return {
    ...shift,
    status: "closed",
    closedAt,
    countedCash: input.countedCash,
    expectedCash,
    variance,
    notes: input.notes,
    updatedAt: closedAt,
  };
}
