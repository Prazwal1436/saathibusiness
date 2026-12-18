import "server-only";

import { collections, newId } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import type { PaymentMethod, PurchaseDoc, UserRole } from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { buildLines, type RawLine } from "@/server/documents";
import { moveStock } from "@/server/inventory";
import { nextPurchaseNumber } from "@/server/sequences";

export interface CreatePurchaseInput {
  businessId: string;
  branchId?: string | null;
  userId: string;
  userRole: UserRole;
  supplierId: string | null;
  supplierName: string;
  supplierPan?: string;
  supplierInvoiceNumber: string;
  supplierInvoiceDate?: Date | null;
  rawLines: RawLine[];
  paymentMethod: PaymentMethod;
  paidAmount?: number;
  transportCost?: number;
  otherCharges?: number;
  dueDate?: Date | null;
  goodsType?: "domestic" | "imported";
  capitalGoods?: boolean;
  inputVatEligible?: boolean;
  notes?: string;
  date?: Date;
}

/**
 * Posts a purchase atomically: stock-in at the invoiced cost, supplier payable
 * (or cash payment), input VAT, freight/other charges and a balanced journal.
 * The same supplier invoice can never be posted twice.
 */
export async function createPurchase(
  input: CreatePurchaseInput,
): Promise<PurchaseDoc> {
  return withTransaction(async (session) => {
    const { businesses, parties, purchases } = await collections();
    const business = await businesses.findOne(
      { _id: input.businessId },
      { session },
    );
    if (!business) throw new Error("Business not found.");
    if (business.status !== "active") {
      throw new Error("This business is suspended. Purchases are paused.");
    }

    const supplierInvoiceNumber = input.supplierInvoiceNumber.trim().slice(0, 60);
    if (!supplierInvoiceNumber) {
      throw new Error("Enter the supplier's invoice number.");
    }
    if (
      await purchases.findOne({
        businessId: input.businessId,
        supplierName: input.supplierName.trim(),
        invoiceNumber: supplierInvoiceNumber,
      })
    ) {
      throw new Error(
        "A purchase with this supplier invoice number was already recorded.",
      );
    }

    await ensureChartOfAccounts(input.businessId, session);
    const built = await buildLines(input.businessId, input.rawLines, session);

    let supplier = null;
    if (input.supplierId) {
      supplier = await parties.findOne(
        { _id: input.supplierId, businessId: input.businessId },
        { session },
      );
      if (!supplier) throw new Error("Supplier not found in this business.");
    }

    const transportCost = Math.max(0, Math.round(input.transportCost ?? 0));
    const otherCharges = Math.max(0, Math.round(input.otherCharges ?? 0));
    const total = built.total + transportCost + otherCharges;
    const fallbackPaid = input.paymentMethod === "credit" ? 0 : total;
    const paidAmount = Math.max(
      0,
      Math.min(Math.round(input.paidAmount ?? fallbackPaid), total),
    );
    const due = total - paidAmount;
    if (due > 0 && !supplier) {
      throw new Error("Select a supplier to record a credit purchase.");
    }

    const now = input.date ?? new Date();
    const purchaseId = await newId();
    const purchaseNumber = await nextPurchaseNumber(input.businessId, session);

    const exemptAmount = built.lines
      .filter((line) => line.taxRate === 0)
      .reduce((sum, line) => sum + line.amount, 0);
    const taxableAmount = built.subtotal - exemptAmount;

    for (const line of built.lines) {
      if (!line.productId) continue;
      await moveStock(
        {
          businessId: input.businessId,
          branchId: input.branchId ?? null,
          productId: line.productId,
          type: "purchase",
          qty: line.qty,
          unitCost: line.unitPrice,
          referenceType: "purchase",
          referenceId: purchaseId,
          referenceNumber: purchaseNumber,
          note: `${purchaseNumber} / ${supplierInvoiceNumber}`,
          createdBy: input.userId,
        },
        session,
      );
    }

    const purchase: PurchaseDoc = {
      _id: purchaseId,
      businessId: input.businessId,
      branchId: input.branchId ?? null,
      supplierId: supplier?._id ?? null,
      supplierName: supplier?.name ?? (input.supplierName.trim() || "Cash supplier"),
      invoiceNumber: supplierInvoiceNumber,
      supplierInvoiceDate: input.supplierInvoiceDate ?? null,
      date: now,
      lines: built.lines,
      subtotal: built.subtotal,
      taxAmount: built.taxAmount,
      discount: built.lines.reduce((sum, line) => sum + line.discount, 0),
      transportCost,
      otherCharges,
      total,
      paidAmount,
      paymentMethod: input.paymentMethod,
      paymentStatus: due === 0 ? "paid" : paidAmount === 0 ? "credit" : "partial",
      dueDate: input.dueDate ?? null,
      kind: "purchase",
      relatedPurchaseId: null,
      supplierPan: supplier?.pan ?? input.supplierPan ?? "",
      goodsType: input.goodsType ?? "domestic",
      capitalGoods: input.capitalGoods ?? false,
      inputVatEligible: input.inputVatEligible ?? true,
      exemptAmount,
      taxableAmount,
      tdsRate: 0,
      tdsSection: "",
      tdsAmount: 0,
      tdsPostedAt: null,
      notes: input.notes ?? "",
      createdAt: now,
      createdBy: input.userId,
    };
    await purchases.insertOne(purchase, { session });

    const paidAccount =
      input.paymentMethod === "cash" ? ACCOUNT.cash : ACCOUNT.bank;

    await postJournal(
      {
        businessId: input.businessId,
        date: now,
        memo: `Purchase ${purchaseNumber} (supplier ${supplierInvoiceNumber})`,
        sourceType: "purchase",
        sourceId: purchaseId,
        lines: [
          { code: ACCOUNT.inventory, debit: built.subtotal + transportCost },
          ...(otherCharges > 0
            ? [{ code: ACCOUNT.expenses, debit: otherCharges }]
            : []),
          ...(built.taxAmount > 0
            ? [{ code: ACCOUNT.inputVat, debit: built.taxAmount }]
            : []),
          ...(paidAmount > 0 ? [{ code: paidAccount, credit: paidAmount }] : []),
          ...(due > 0 ? [{ code: ACCOUNT.payable, credit: due }] : []),
        ],
      },
      session,
    );

    if (supplier && due > 0) {
      await parties.updateOne(
        { _id: supplier._id, businessId: input.businessId },
        { $inc: { balance: -due }, $set: { updatedAt: now } },
        { session },
      );
    }

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "purchase.post",
      targetType: "purchase",
      targetId: purchaseId,
      meta: {
        purchaseNumber,
        supplierInvoiceNumber,
        total,
        paidAmount,
        transportCost,
        otherCharges,
      },
      session,
    });

    return purchase;
  });
}

export interface ReturnPurchaseInput {
  businessId: string;
  purchaseId: string;
  userId: string;
  userRole: UserRole;
  reason: string;
}

/**
 * Reverses a posted purchase in full: stock back out, supplier payable
 * restored (or cash refunded for a cash purchase), input VAT reversed and an
 * opposite journal. One return per purchase.
 */
export async function returnPurchase(
  input: ReturnPurchaseInput,
): Promise<PurchaseDoc> {
  return withTransaction(async (session) => {
    const { parties, purchases } = await collections();
    const original = await purchases.findOne(
      { _id: input.purchaseId, businessId: input.businessId },
      { session },
    );
    if (!original) throw new Error("Purchase not found.");
    if (original.kind === "return") throw new Error("A return cannot be returned.");
    if (
      await purchases.findOne(
        {
          businessId: input.businessId,
          relatedPurchaseId: original._id,
          kind: "return",
        },
        { session },
      )
    ) {
      throw new Error("This purchase was already returned.");
    }

    const now = new Date();
    const returnId = await newId();
    const returnNumber = `RET-${original.invoiceNumber}`;

    for (const line of original.lines) {
      if (!line.productId) continue;
      await moveStock(
        {
          businessId: input.businessId,
          branchId: original.branchId ?? null,
          productId: line.productId,
          type: "purchase_return",
          qty: -line.qty,
          unitCost: line.unitPrice,
          referenceType: "purchase",
          referenceId: returnId,
          referenceNumber: returnNumber,
          note: `Return of ${original.invoiceNumber}: ${input.reason}`,
          createdBy: input.userId,
        },
        session,
      );
    }

    const supplierId = original.supplierId;
    const refundToCash = !supplierId;
    const doc: PurchaseDoc = {
      ...original,
      _id: returnId,
      invoiceNumber: returnNumber,
      date: now,
      paidAmount: original.total,
      paymentStatus: "paid",
      kind: "return",
      relatedPurchaseId: original._id,
      notes: input.reason,
      createdAt: now,
      createdBy: input.userId,
    };
    await purchases.insertOne(doc, { session });

    await postJournal(
      {
        businessId: input.businessId,
        date: now,
        memo: `Purchase return ${returnNumber}`,
        sourceType: "purchase",
        sourceId: returnId,
        lines: [
          ...(refundToCash
            ? [{ code: ACCOUNT.cash, debit: original.total }]
            : [{ code: ACCOUNT.payable, debit: original.total }]),
          {
            code: ACCOUNT.inventory,
            credit: original.subtotal + (original.transportCost ?? 0),
          },
          ...((original.otherCharges ?? 0) > 0
            ? [{ code: ACCOUNT.expenses, credit: original.otherCharges ?? 0 }]
            : []),
          ...(original.taxAmount > 0
            ? [{ code: ACCOUNT.inputVat, credit: original.taxAmount }]
            : []),
        ],
      },
      session,
    );

    if (supplierId) {
      await parties.updateOne(
        { _id: supplierId, businessId: input.businessId },
        { $inc: { balance: original.total }, $set: { updatedAt: now } },
        { session },
      );
    }

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "purchase.return",
      targetType: "purchase",
      targetId: returnId,
      meta: {
        returnNumber,
        originalId: original._id,
        total: original.total,
        reason: input.reason,
      },
      session,
    });

    return doc;
  });
}
