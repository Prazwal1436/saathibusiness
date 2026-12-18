import "server-only";

import type { ClientSession } from "mongodb";
import { collections, newId } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import type {
  OpeningStockDoc,
  OpeningStockReview,
  StockDocumentationStatus,
  TaxEligibility,
  UserRole,
} from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { moveStock } from "@/server/inventory";
import { nextSequence } from "@/server/sequences";

export interface RecordOpeningStockInput {
  businessId: string;
  branchId?: string | null;
  userId: string;
  userRole: UserRole;
  productId: string;
  qty: number;
  salePrice: number;
  documentedUnitCost: number;
  declaredUnitCost: number;
  taxRate: number;
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: Date | null;
  evidence: string;
  documentationStatus: StockDocumentationStatus;
  notes: string;
}

async function nextOpeningReference(
  businessId: string,
  session: ClientSession,
): Promise<string> {
  const year = new Date().getFullYear();
  const value = await nextSequence(businessId, `opening:${year}`, session);
  return `OPN-${year}-${String(value).padStart(4, "0")}`;
}

/**
 * Records one opening-stock item: posts the physical quantity, values the
 * inventory at the owner's declared (commercial) cost against equity, and
 * keeps the documented invoice cost and tax view as metadata for review.
 * No VAT credit is ever posted from this document.
 */
export async function recordOpeningStock(
  input: RecordOpeningStockInput,
): Promise<OpeningStockDoc> {
  if (input.qty <= 0) throw new Error("Enter a quantity greater than zero.");
  if (input.documentedUnitCost < 0 || input.declaredUnitCost < 0) {
    throw new Error("Costs cannot be negative.");
  }

  return withTransaction(async (session) => {
    const { products, openingStock } = await collections();
    const product = await products.findOne(
      { _id: input.productId, businessId: input.businessId },
      { session },
    );
    if (!product) throw new Error("Product not found in this business.");

    const openingId = await newId();
    const reference = await nextOpeningReference(input.businessId, session);
    const now = new Date();

    const documentedValue = Math.round(input.qty * input.documentedUnitCost);
    const declaredValue = Math.round(input.qty * input.declaredUnitCost);
    const discrepancy = declaredValue - documentedValue;

    await moveStock(
      {
        businessId: input.businessId,
        productId: product._id,
        type: "opening",
        qty: input.qty,
        unitCost: input.declaredUnitCost,
        referenceType: "manual",
        referenceId: openingId,
        note: `Opening stock ${reference}`,
        createdBy: input.userId,
      },
      session,
    );

    if (declaredValue > 0) {
      await ensureChartOfAccounts(input.businessId, session);
      await postJournal(
        {
          businessId: input.businessId,
          date: now,
          memo: `Opening stock ${reference}: ${product.name}`,
          sourceType: "opening",
          sourceId: openingId,
          lines: [
            { code: ACCOUNT.inventory, debit: declaredValue },
            { code: ACCOUNT.equity, credit: declaredValue },
          ],
        },
        session,
      );
    }

    const doc: OpeningStockDoc = {
      _id: openingId,
      businessId: input.businessId,
      branchId: input.branchId ?? null,
      reference,
      date: now,
      productId: product._id,
      productName: product.name,
      sku: product.sku,
      unit: product.unit,
      qty: input.qty,
      salePrice: input.salePrice,
      documentedUnitCost: input.documentedUnitCost,
      declaredUnitCost: input.declaredUnitCost,
      taxRate: input.taxRate,
      supplierId: null,
      supplierName: input.supplierName,
      invoiceNumber: input.invoiceNumber,
      invoiceDate: input.invoiceDate,
      evidence: input.evidence,
      documentationStatus: input.documentationStatus,
      verificationStatus: "unverified",
      taxEligibility: "needs_review",
      notes: input.notes,
      documentedValue,
      declaredValue,
      discrepancy,
      taxAllowableValue: 0,
      reviewLog: [],
      createdAt: now,
      createdBy: input.userId,
    };

    await openingStock.insertOne(doc, { session });

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "opening_stock.record",
      targetType: "opening_stock",
      targetId: openingId,
      meta: {
        reference,
        productId: product._id,
        qty: input.qty,
        documentedValue,
        declaredValue,
        discrepancy,
        documentationStatus: input.documentationStatus,
      },
      session,
    });

    return doc;
  });
}

export interface ReviewOpeningStockInput {
  businessId: string;
  openingId: string;
  actorUserId: string;
  actorRole: UserRole;
  action: OpeningStockReview["action"];
  taxEligibility?: TaxEligibility;
  correctedSupplierName?: string;
  correctedInvoiceNumber?: string;
  correctedEvidence?: string;
  note: string;
}

/**
 * Adds a review step to the immutable opening document. Posted quantities and
 * costs never change; only the verification and tax-review metadata does, and
 * every change is appended to the review log.
 */
export async function reviewOpeningStock(
  input: ReviewOpeningStockInput,
): Promise<OpeningStockDoc> {
  const { openingStock } = await collections();
  const current = await openingStock.findOne({
    _id: input.openingId,
    businessId: input.businessId,
  });
  if (!current) throw new Error("Opening stock entry not found.");

  const now = new Date();
  const updates: Partial<OpeningStockDoc> = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};

  switch (input.action) {
    case "supplier_confirm":
      before.verificationStatus = current.verificationStatus;
      updates.verificationStatus = "supplier_confirmed";
      after.verificationStatus = "supplier_confirmed";
      break;
    case "accountant_review":
      before.verificationStatus = current.verificationStatus;
      updates.verificationStatus = "accountant_reviewed";
      after.verificationStatus = "accountant_reviewed";
      break;
    case "approve":
      before.verificationStatus = current.verificationStatus;
      updates.verificationStatus = "approved";
      after.verificationStatus = "approved";
      break;
    case "reject":
      before.verificationStatus = current.verificationStatus;
      updates.verificationStatus = "rejected";
      after.verificationStatus = "rejected";
      break;
    case "tax_review": {
      const eligibility = input.taxEligibility ?? "needs_review";
      before.taxEligibility = current.taxEligibility;
      before.taxAllowableValue = current.taxAllowableValue;
      updates.taxEligibility = eligibility;
      updates.taxAllowableValue =
        eligibility === "eligible" ? current.documentedValue : 0;
      after.taxEligibility = eligibility;
      after.taxAllowableValue = updates.taxAllowableValue;
      break;
    }
    case "correction":
      before.supplierName = current.supplierName;
      before.invoiceNumber = current.invoiceNumber;
      before.evidence = current.evidence;
      updates.supplierName = input.correctedSupplierName ?? current.supplierName;
      updates.invoiceNumber =
        input.correctedInvoiceNumber ?? current.invoiceNumber;
      updates.evidence = input.correctedEvidence ?? current.evidence;
      after.supplierName = updates.supplierName;
      after.invoiceNumber = updates.invoiceNumber;
      after.evidence = updates.evidence;
      break;
    default:
      throw new Error("Unknown review action.");
  }

  const review: OpeningStockReview = {
    at: now,
    actorUserId: input.actorUserId,
    actorRole: input.actorRole,
    action: input.action,
    note: input.note,
    before,
    after,
  };

  await openingStock.updateOne(
    { _id: current._id, businessId: input.businessId },
    { $set: updates, $push: { reviewLog: review } },
  );

  await recordAudit({
    actorUserId: input.actorUserId,
    actorRole: input.actorRole,
    action: `opening_stock.${input.action}`,
    targetType: "opening_stock",
    targetId: current._id,
    meta: { businessId: input.businessId, note: input.note, ...after },
  });

  return { ...current, ...updates, reviewLog: [...current.reviewLog, review] };
}
