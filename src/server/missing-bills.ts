import "server-only";

import { collections, newId } from "@/lib/collections";
import type {
  MissingBillCaseDoc,
  MissingBillLog,
  TaxEligibility,
  UserRole,
} from "@/lib/types";
import { recordAudit } from "@/server/audit";
import { nextSequence } from "@/server/sequences";

export interface CreateMissingBillInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  productId: string;
  productName: string;
  qty: number;
  estimatedUnitCost: number;
  purchasePeriodFrom: Date | null;
  purchasePeriodTo: Date | null;
  supplierName: string;
  supplierContact: string;
  khataReference: string;
  paymentEvidence: string;
  deliveryReceipt: string;
  otherEvidence: string;
  notes: string;
}

async function nextReference(businessId: string, prefix: string) {
  const year = new Date().getFullYear();
  const value = await nextSequence(businessId, `${prefix}:${year}`);
  return `${prefix === "missing_bill" ? "MBC" : "REF"}-${year}-${String(value).padStart(4, "0")}`;
}

/**
 * Declares goods held without a valid purchase invoice. This only records the
 * owner's account and the evidence they have; it never creates a purchase or
 * an invoice.
 */
export async function createMissingBillCase(
  input: CreateMissingBillInput,
): Promise<MissingBillCaseDoc> {
  if (input.qty <= 0) throw new Error("Enter a quantity greater than zero.");
  if (input.estimatedUnitCost < 0) {
    throw new Error("The approximate cost cannot be negative.");
  }

  const { missingBillCases } = await collections();
  const now = new Date();
  const reference = await nextReference(input.businessId, "missing_bill");

  const doc: MissingBillCaseDoc = {
    _id: await newId(),
    businessId: input.businessId,
    reference,
    productId: input.productId || null,
    productName: input.productName,
    qty: input.qty,
    estimatedUnitCost: input.estimatedUnitCost,
    purchasePeriodFrom: input.purchasePeriodFrom,
    purchasePeriodTo: input.purchasePeriodTo,
    supplierId: null,
    supplierName: input.supplierName,
    supplierContact: input.supplierContact,
    khataReference: input.khataReference,
    paymentEvidence: input.paymentEvidence,
    deliveryReceipt: input.deliveryReceipt,
    otherEvidence: input.otherEvidence,
    status: "open",
    invoiceRequestedAt: null,
    receivedInvoiceNumber: "",
    receivedInvoiceDate: null,
    taxEligibility: "needs_review",
    resolutionNote: "",
    caseLog: [
      {
        at: now,
        actorUserId: input.userId,
        actorRole: input.userRole,
        action: "declare",
        note: input.notes,
      },
    ],
    createdAt: now,
    createdBy: input.userId,
    updatedAt: now,
  };

  await missingBillCases.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "missing_bill.declare",
    targetType: "missing_bill",
    targetId: doc._id,
    meta: {
      reference,
      supplierName: input.supplierName,
      qty: input.qty,
      estimatedValue: Math.round(input.qty * input.estimatedUnitCost),
    },
  });

  return doc;
}

export interface UpdateMissingBillInput {
  businessId: string;
  caseId: string;
  actorUserId: string;
  actorRole: UserRole;
  action: MissingBillLog["action"];
  resolution?: "resolved" | "partially_resolved" | "unresolved";
  receivedInvoiceNumber?: string;
  receivedInvoiceDate?: Date | null;
  taxEligibility?: TaxEligibility;
  note: string;
}

/**
 * Advances a case through evidence recovery. Status and evidence metadata
 * change; the declaration itself stays in the case log.
 */
export async function updateMissingBillCase(
  input: UpdateMissingBillInput,
): Promise<MissingBillCaseDoc> {
  const { missingBillCases } = await collections();
  const current = await missingBillCases.findOne({
    _id: input.caseId,
    businessId: input.businessId,
  });
  if (!current) throw new Error("Case not found in this business.");

  const now = new Date();
  const updates: Partial<MissingBillCaseDoc> = {};
  const before: Record<string, unknown> = { status: current.status };
  const after: Record<string, unknown> = {};

  switch (input.action) {
    case "request_invoice":
      updates.status = "invoice_requested";
      updates.invoiceRequestedAt = now;
      after.status = updates.status;
      after.invoiceRequestedAt = now;
      break;
    case "supplier_response":
      updates.status = "supplier_responded";
      updates.receivedInvoiceNumber = input.receivedInvoiceNumber ?? "";
      updates.receivedInvoiceDate = input.receivedInvoiceDate ?? null;
      updates.taxEligibility = input.taxEligibility ?? current.taxEligibility;
      after.status = updates.status;
      after.receivedInvoiceNumber = updates.receivedInvoiceNumber;
      after.receivedInvoiceDate = updates.receivedInvoiceDate;
      after.taxEligibility = updates.taxEligibility;
      break;
    case "escalate":
      updates.status = "escalated";
      after.status = updates.status;
      break;
    case "resolve":
      updates.status = input.resolution ?? "unresolved";
      updates.resolutionNote = input.note;
      updates.taxEligibility = input.taxEligibility ?? current.taxEligibility;
      after.status = updates.status;
      after.taxEligibility = updates.taxEligibility;
      break;
    case "reopen":
      updates.status = "open";
      after.status = updates.status;
      break;
    default:
      throw new Error("Unknown case action.");
  }

  const log: MissingBillLog = {
    at: now,
    actorUserId: input.actorUserId,
    actorRole: input.actorRole,
    action: input.action,
    note: input.note,
    before,
    after,
  };

  await missingBillCases.updateOne(
    { _id: current._id, businessId: input.businessId },
    { $set: { ...updates, updatedAt: now }, $push: { caseLog: log } },
  );

  await recordAudit({
    actorUserId: input.actorUserId,
    actorRole: input.actorRole,
    action: `missing_bill.${input.action}`,
    targetType: "missing_bill",
    targetId: current._id,
    meta: { businessId: input.businessId, note: input.note, ...after },
  });

  return { ...current, ...updates, caseLog: [...current.caseLog, log] };
}
