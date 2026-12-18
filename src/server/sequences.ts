import "server-only";

import type { ClientSession } from "mongodb";
import { collections } from "@/lib/collections";

/**
 * Atomically increments a per-tenant counter. The _id key makes the write a
 * single upsert, so two concurrent checkouts can never share a number.
 */
export async function nextSequence(
  businessId: string,
  key: string,
  session?: ClientSession,
): Promise<number> {
  const { sequences } = await collections();
  const doc = await sequences.findOneAndUpdate(
    { _id: `${businessId}:${key}` },
    {
      $inc: { value: 1 },
      $set: { updatedAt: new Date() },
      $setOnInsert: { businessId, key },
    },
    { upsert: true, returnDocument: "after", session },
  );
  return doc?.value ?? 1;
}

function pad(value: number): string {
  return String(value).padStart(4, "0");
}

/**
 * Invoice numbering policy is a legal decision (see the proposal), so this is
 * a simple, transparent series: INV-<calendar year>-0001 per tenant.
 */
export async function nextInvoiceNumber(
  businessId: string,
  session?: ClientSession,
): Promise<string> {
  const year = new Date().getFullYear();
  const value = await nextSequence(businessId, `invoice:${year}`, session);
  return `INV-${year}-${pad(value)}`;
}

export async function nextPurchaseNumber(
  businessId: string,
  session?: ClientSession,
): Promise<string> {
  const year = new Date().getFullYear();
  const value = await nextSequence(businessId, `purchase:${year}`, session);
  return `PUR-${year}-${pad(value)}`;
}

export async function nextOrderNumber(
  businessId: string,
  session?: ClientSession,
): Promise<string> {
  const year = new Date().getFullYear();
  const value = await nextSequence(businessId, `order:${year}`, session);
  return `ORD-${year}-${pad(value)}`;
}

export async function nextQuotationNumber(
  businessId: string,
  session?: ClientSession,
): Promise<string> {
  const year = new Date().getFullYear();
  const value = await nextSequence(businessId, `quotation:${year}`, session);
  return `QUO-${year}-${pad(value)}`;
}

export async function nextWorkOrderNumber(
  businessId: string,
  session?: ClientSession,
): Promise<string> {
  const year = new Date().getFullYear();
  const value = await nextSequence(businessId, `work_order:${year}`, session);
  return `WO-${year}-${pad(value)}`;
}

export async function nextRepairNumber(
  businessId: string,
  session?: ClientSession,
): Promise<string> {
  const year = new Date().getFullYear();
  const value = await nextSequence(businessId, `repair:${year}`, session);
  return `JOB-${year}-${pad(value)}`;
}
