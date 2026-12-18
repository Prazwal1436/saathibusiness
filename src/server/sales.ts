import "server-only";

import type { ClientSession } from "mongodb";
import { collections, newId } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import type { PaymentMethod, SaleDoc, UserRole } from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { assertStockAvailable, buildLines, type RawLine } from "@/server/documents";
import { moveStock } from "@/server/inventory";
import { nextInvoiceNumber } from "@/server/sequences";

function tenderAccount(method: PaymentMethod): string {
  if (method === "cash") return ACCOUNT.cash;
  if (method === "wallet") return ACCOUNT.wallet;
  return ACCOUNT.bank;
}

export interface CreateSaleInput {
  businessId: string;
  branchId?: string | null;
  userId: string;
  userRole: UserRole;
  customerId: string | null;
  rawLines: RawLine[];
  paymentMethod: PaymentMethod;
  /** Mixed tender. When present it overrides the single paidAmount fields. */
  paymentSplits?: { method: PaymentMethod; amount: number }[];
  /** Paisa actually received now. Defaults to the full total for cash-like payments. */
  paidAmount?: number;
  /** Customer advance already held as a liability, applied to this invoice. */
  advanceApplied?: number;
  notes?: string;
  date?: Date;
}

/**
 * Posts a sale: immutable invoice snapshot, stock-out movements, one balanced
 * revenue journal plus a separate cost-of-goods journal, and the customer
 * Khata balance. Invoice numbers come from an atomic per-tenant sequence.
 */
export async function createSale(input: CreateSaleInput): Promise<SaleDoc> {
  return withTransaction((session) => postSale(input, session));
}

async function postSale(
  input: CreateSaleInput,
  session: ClientSession,
): Promise<SaleDoc> {
  const { businesses, parties, sales } = await collections();
  const business = await businesses.findOne(
    { _id: input.businessId },
    { session },
  );
  if (!business) throw new Error("Business not found.");
  if (business.status !== "active") {
    throw new Error("This business is suspended. Sales are paused.");
  }

  await ensureChartOfAccounts(input.businessId, session);
  const built = await buildLines(input.businessId, input.rawLines, session);
  await assertStockAvailable(input.businessId, built.lines, session);

  let customer = null;
  if (input.customerId) {
    customer = await parties.findOne(
      {
        _id: input.customerId,
        businessId: input.businessId,
      },
      { session },
    );
    if (!customer) throw new Error("Customer not found in this business.");
  }

  const total = built.total;
  const advanceApplied = Math.max(
    0,
    Math.min(Math.round(input.advanceApplied ?? 0), total),
  );
  const requestedSplits = (input.paymentSplits ?? [])
    .map((split) => ({
      method: split.method,
      amount: Math.max(0, Math.round(split.amount)),
    }))
    .filter((split) => split.amount > 0);
  const tendered = requestedSplits.filter((split) => split.method !== "credit");
  const creditTendered = requestedSplits
    .filter((split) => split.method === "credit")
    .reduce((sum, split) => sum + split.amount, 0);
  const splitPaidNow = tendered.reduce((sum, split) => sum + split.amount, 0);

  let paidNow: number;
  if (requestedSplits.length > 0) {
    if (splitPaidNow + advanceApplied > total) {
      throw new Error("The payment is more than the invoice total.");
    }
    if (splitPaidNow + creditTendered + advanceApplied > total) {
      throw new Error("Tendered amounts are more than the invoice total.");
    }
    paidNow = splitPaidNow;
  } else {
    const fallbackPaid =
      input.paymentMethod === "credit" ? 0 : total - advanceApplied;
    paidNow = Math.max(
      0,
      Math.min(
        Math.round(input.paidAmount ?? fallbackPaid),
        total - advanceApplied,
      ),
    );
  }

  const paidAmount = paidNow + advanceApplied;
  const due = total - paidAmount;
  if (due > 0 && !customer) {
    throw new Error("Select a customer to record a credit (unpaid) sale.");
  }

  const tenderLines =
    requestedSplits.length > 0
      ? tendered
      : paidNow > 0
        ? [{ method: input.paymentMethod, amount: paidNow }]
        : [];
  const storedSplits = [
    ...tenderLines,
    ...(due > 0 ? [{ method: "credit" as PaymentMethod, amount: due }] : []),
  ];

  const exemptAmount = built.lines
    .filter(
      (line) =>
        line.taxRate === 0 &&
        !(line.taxClassification ?? "").toLowerCase().includes("zero"),
    )
    .reduce((sum, line) => sum + line.amount, 0);
  const zeroRatedAmount = built.lines
    .filter(
      (line) =>
        line.taxRate === 0 &&
        (line.taxClassification ?? "").toLowerCase().includes("zero"),
    )
    .reduce((sum, line) => sum + line.amount, 0);

  const now = input.date ?? new Date();
  const saleId = await newId();
  const invoiceNumber = await nextInvoiceNumber(input.businessId, session);

  let cogs = 0;
  for (const line of built.lines) {
    if (!line.productId) continue;
    const lineCogs = await moveStock(
      {
        businessId: input.businessId,
        branchId: input.branchId ?? null,
        productId: line.productId,
        type: "sale",
        qty: -line.qty,
        unitCost: line.unitPrice,
        referenceType: "sale",
        referenceId: saleId,
        note: invoiceNumber,
        createdBy: input.userId,
      },
      session,
    );
    line.unitCost = Math.round(lineCogs / line.qty);
    cogs += lineCogs;
  }

  const sale: SaleDoc = {
    _id: saleId,
    businessId: input.businessId,
    branchId: input.branchId ?? null,
    customerId: customer?._id ?? null,
    customerName: customer?.name ?? "Walk-in customer",
    invoiceNumber,
    date: now,
    lines: built.lines,
    subtotal: built.subtotal,
    taxAmount: built.taxAmount,
    discount: built.lines.reduce((sum, line) => sum + line.discount, 0),
    total,
    paidAmount,
    advanceApplied,
    cogsTotal: cogs,
    paymentMethod: input.paymentMethod,
    paymentSplits: storedSplits,
    invoiceType:
      business.panVatStatus === "vat" || business.vatNumber
        ? "vat_invoice"
        : "pan_bill",
    customerPan: customer?.pan ?? "",
    exemptAmount,
    zeroRatedAmount,
    status: "posted",
    notes: input.notes ?? "",
    createdAt: now,
    createdBy: input.userId,
  };
  await sales.insertOne(sale, { session });

  await postJournal(
    {
      businessId: input.businessId,
      date: now,
      memo: `Sale ${invoiceNumber}`,
      sourceType: "sale",
      sourceId: saleId,
      lines: [
        ...tenderLines.map((split) => ({
          code: tenderAccount(split.method),
          debit: split.amount,
        })),
        ...(advanceApplied > 0
          ? [{ code: ACCOUNT.advances, debit: advanceApplied }]
          : []),
        ...(due > 0 ? [{ code: ACCOUNT.receivable, debit: due }] : []),
        { code: ACCOUNT.sales, credit: built.subtotal },
        ...(built.taxAmount > 0
          ? [{ code: ACCOUNT.outputVat, credit: built.taxAmount }]
          : []),
      ],
    },
    session,
  );

  if (cogs > 0) {
    await postJournal(
      {
        businessId: input.businessId,
        date: now,
        memo: `Cost of goods for ${invoiceNumber}`,
        sourceType: "sale",
        sourceId: saleId,
        lines: [
          { code: ACCOUNT.cogs, debit: cogs },
          { code: ACCOUNT.inventory, credit: cogs },
        ],
      },
      session,
    );
  }

  if (customer && due > 0) {
    await parties.updateOne(
      { _id: customer._id, businessId: input.businessId },
      { $inc: { balance: due }, $set: { updatedAt: now } },
      { session },
    );
  }

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "sale.post",
    targetType: "sale",
    targetId: saleId,
    meta: { invoiceNumber, total, paidAmount },
    session,
  });

  return sale;
}

export async function voidSale(
  businessId: string,
  saleId: string,
  userId: string,
  userRole: UserRole,
  reason: string,
): Promise<void> {
  await withTransaction((session) =>
    voidSaleInTransaction(businessId, saleId, userId, userRole, reason, session),
  );
}

async function voidSaleInTransaction(
  businessId: string,
  saleId: string,
  userId: string,
  userRole: UserRole,
  reason: string,
  session: ClientSession,
): Promise<void> {
  const { sales, parties, stockMovements } = await collections();
  const sale = await sales.findOne({ _id: saleId, businessId }, { session });
  if (!sale) throw new Error("Sale not found.");
  if (sale.status === "void") throw new Error("This invoice was already voided.");

  const now = new Date();

  // Restore stock first, at the average cost captured when it left.
  const movements = await stockMovements
    .find(
      { businessId, referenceType: "sale", referenceId: saleId, type: "sale" },
      { session },
    )
    .toArray();
  let restoredCost = 0;
  for (const movement of movements) {
    if (movement.qty >= 0) continue;
    const qty = -movement.qty;
    await moveStock(
      {
        businessId,
        productId: movement.productId,
        type: "sale_return",
        qty,
        unitCost: movement.unitCost,
        referenceType: "sale",
        referenceId: saleId,
        note: `Void ${sale.invoiceNumber}`,
        createdBy: userId,
      },
      session,
    );
    restoredCost += qty * movement.unitCost;
  }

  await sales.updateOne(
    { _id: saleId, businessId },
    {
      $set: {
        status: "void",
        voidReason: reason,
        creditNoteNumber: `CN-${sale.invoiceNumber}`,
        voidedAt: now,
        voidedBy: userId,
      },
    },
    { session },
  );

  const advance = sale.advanceApplied ?? 0;
  const cashPaid = Math.max(0, sale.paidAmount - advance);
  const due = sale.total - sale.paidAmount;
  const tenders =
    sale.paymentSplits && sale.paymentSplits.length > 0
      ? sale.paymentSplits.filter((split) => split.method !== "credit")
      : cashPaid > 0
        ? [{ method: sale.paymentMethod, amount: cashPaid }]
        : [];

  await postJournal(
    {
      businessId,
      date: now,
      memo: `Void ${sale.invoiceNumber}`,
      sourceType: "sale",
      sourceId: saleId,
      lines: [
        { code: ACCOUNT.sales, debit: sale.subtotal },
        ...(sale.taxAmount > 0 ? [{ code: ACCOUNT.outputVat, debit: sale.taxAmount }] : []),
        ...tenders.map((split) => ({
          code: tenderAccount(split.method),
          credit: split.amount,
        })),
        ...(advance > 0 ? [{ code: ACCOUNT.advances, credit: advance }] : []),
        ...(due > 0 ? [{ code: ACCOUNT.receivable, credit: due }] : []),
      ],
    },
    session,
  );

  if (restoredCost > 0) {
    await postJournal(
      {
        businessId,
        date: now,
        memo: `Reverse cost of goods for voided ${sale.invoiceNumber}`,
        sourceType: "sale",
        sourceId: saleId,
        lines: [
          { code: ACCOUNT.inventory, debit: restoredCost },
          { code: ACCOUNT.cogs, credit: restoredCost },
        ],
      },
      session,
    );
  }

  if (sale.customerId && due > 0) {
    await parties.updateOne(
      { _id: sale.customerId, businessId },
      { $inc: { balance: -due }, $set: { updatedAt: now } },
      { session },
    );
  }

  await recordAudit({
    actorUserId: userId,
    actorRole: userRole,
    action: "sale.void",
    targetType: "sale",
    targetId: saleId,
    meta: {
      invoiceNumber: sale.invoiceNumber,
      creditNoteNumber: `CN-${sale.invoiceNumber}`,
      reason,
      restoredCost,
    },
    session,
  });
}
