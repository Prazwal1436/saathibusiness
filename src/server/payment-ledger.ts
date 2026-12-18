import "server-only";

import type { ClientSession } from "mongodb";
import { collections, newId } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import type {
  PaymentAllocation,
  PaymentDoc,
  PaymentKind,
  UserRole,
} from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { nextSequence } from "@/server/sequences";

export type PaymentTender = PaymentDoc["method"];

function tenderAccount(method: PaymentTender): string {
  if (method === "cash") return ACCOUNT.cash;
  if (method === "wallet") return ACCOUNT.wallet;
  return ACCOUNT.bank;
}

export interface AllocationInput {
  targetType: PaymentAllocation["targetType"];
  targetId: string | null;
  targetNumber?: string;
  amount: number;
}

export interface PostPaymentInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  partyId: string | null;
  direction: "in" | "out";
  method: PaymentTender;
  amount: number;
  /** Apply to invoices/orders/contracts. Any remainder becomes an advance. */
  allocations?: AllocationInput[];
  kind?: PaymentKind;
  referenceType?: PaymentDoc["referenceType"];
  referenceId?: string | null;
  providerReference?: string;
  refundOf?: string | null;
  /** When set, an outflow is posted to this expense account instead of payable. */
  expenseAccountCode?: string;
  /** Explicit debit split for an outflow (e.g. loan principal + interest). */
  debitLines?: { code: string; amount: number }[];
  note?: string;
  date?: Date;
}

export interface PostPaymentResult {
  payment: PaymentDoc;
  /** Amount applied against invoice receivables. */
  applied: number;
  /** Credit held for the customer (order deposits, overpayment, advance). */
  unallocated: number;
}

/**
 * The single place that records money. It applies allocations without posting
 * revenue twice, updates the party balance, writes one balanced journal and
 * stores one numbered payment document.
 */
export async function postPaymentInSession(
  input: PostPaymentInput,
  session: ClientSession,
): Promise<PostPaymentResult> {
  const amount = Math.round(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Enter an amount greater than zero.");
  }

  const { orders, parties, payments, purchases, sales } = await collections();
  const now = input.date ?? new Date();

  const requested = (input.allocations ?? [])
    .map((allocation) => ({
      ...allocation,
      amount: Math.max(0, Math.round(allocation.amount)),
    }))
    .filter((allocation) => allocation.amount > 0);

  let remaining = amount;
  let receivableApplied = 0;
  let advanceApplied = 0;
  let resolvedPartyId = input.partyId;
  const appliedAllocations: PaymentAllocation[] = [];

  for (const allocation of requested) {
    if (remaining <= 0) break;
    const want = Math.min(allocation.amount, remaining);

    if (allocation.targetType === "sale" && allocation.targetId) {
      const sale = await sales.findOne(
        { _id: allocation.targetId, businessId: input.businessId },
        { session },
      );
      if (!sale) throw new Error("Invoice not found in this business.");
      if (sale.status !== "posted") {
        throw new Error(`Invoice ${sale.invoiceNumber} is void.`);
      }
      if (input.partyId && sale.customerId && sale.customerId !== input.partyId) {
        throw new Error("That invoice belongs to a different customer.");
      }
      resolvedPartyId = resolvedPartyId ?? sale.customerId;
      const due = Math.max(0, sale.total - sale.paidAmount);
      const applied = Math.min(want, due);
      if (applied > 0) {
        await sales.updateOne(
          { _id: sale._id, businessId: input.businessId },
          { $inc: { paidAmount: applied } },
          { session },
        );
        appliedAllocations.push({
          targetType: "sale",
          targetId: sale._id,
          targetNumber: sale.invoiceNumber,
          amount: applied,
        });
        receivableApplied += applied;
        remaining -= applied;
      }
      continue;
    }

    if (allocation.targetType === "purchase" && allocation.targetId) {
      const purchase = await purchases.findOne(
        { _id: allocation.targetId, businessId: input.businessId },
        { session },
      );
      if (!purchase) throw new Error("Purchase not found in this business.");
      resolvedPartyId = resolvedPartyId ?? purchase.supplierId;
      const due = Math.max(0, purchase.total - purchase.paidAmount);
      const applied = Math.min(want, due);
      if (applied > 0) {
        await purchases.updateOne(
          { _id: purchase._id, businessId: input.businessId },
          { $inc: { paidAmount: applied } },
          { session },
        );
        appliedAllocations.push({
          targetType: "purchase",
          targetId: purchase._id,
          targetNumber: purchase.invoiceNumber,
          amount: applied,
        });
        remaining -= applied;
      }
      continue;
    }

    if (allocation.targetType === "order" && allocation.targetId) {
      const order = await orders.findOne(
        { _id: allocation.targetId, businessId: input.businessId },
        { session },
      );
      if (!order) throw new Error("Order not found in this business.");
      const room = Math.max(0, order.total - order.advancePaid);
      const applied = Math.min(want, room);
      if (applied > 0) {
        await orders.updateOne(
          { _id: order._id, businessId: input.businessId },
          { $inc: { advancePaid: applied }, $set: { updatedAt: now } },
          { session },
        );
        appliedAllocations.push({
          targetType: "order",
          targetId: order._id,
          targetNumber: order.orderNumber,
          amount: applied,
        });
        advanceApplied += applied;
        remaining -= applied;
      }
      continue;
    }

    // Service contracts and projects have no posted balance document yet, so
    // the money is held as a customer advance until it is invoiced.
    const applied = Math.min(want, remaining);
    appliedAllocations.push({
      targetType: allocation.targetType,
      targetId: allocation.targetId,
      targetNumber: allocation.targetNumber ?? "",
      amount: applied,
    });
    advanceApplied += applied;
    remaining -= applied;
  }

  const unallocated = remaining;
  let advanceTotal = advanceApplied + unallocated;

  const party = resolvedPartyId
    ? await parties.findOne(
        { _id: resolvedPartyId, businessId: input.businessId },
        { session },
      )
    : null;
  if (resolvedPartyId && !party) {
    throw new Error("Customer or supplier not found in this business.");
  }

  // A plain receipt settles an existing receivable before it becomes credit.
  if (
    requested.length === 0 &&
    input.direction === "in" &&
    party &&
    party.balance > 0
  ) {
    const shift = Math.min(advanceTotal, party.balance);
    receivableApplied += shift;
    advanceTotal -= shift;
  }

  if (party) {
    await parties.updateOne(
      { _id: party._id, businessId: input.businessId },
      {
        $inc: {
          balance:
            input.direction === "in"
              ? -(receivableApplied + advanceTotal)
              : amount,
        },
        $set: { updatedAt: now },
      },
      { session },
    );
  }

  await ensureChartOfAccounts(input.businessId, session);

  const year = now.getFullYear();
  const sequence = await nextSequence(
    input.businessId,
    `payment:${year}`,
    session,
  );
  const number = `PAY-${year}-${String(sequence).padStart(4, "0")}`;
  const paymentId = await newId();

  await postJournal(
    {
      businessId: input.businessId,
      date: now,
      memo: `${input.direction === "in" ? "Receipt" : "Payment"} ${number}${
        party ? ` · ${party.name}` : ""
      }`,
      sourceType: "payment",
      sourceId: paymentId,
      lines:
        input.direction === "in"
          ? [
              { code: tenderAccount(input.method), debit: amount },
              ...(receivableApplied > 0
                ? [{ code: ACCOUNT.receivable, credit: receivableApplied }]
                : []),
              ...(advanceTotal > 0
                ? [{ code: ACCOUNT.advances, credit: advanceTotal }]
                : []),
            ]
          : [
              ...(input.debitLines && input.debitLines.length > 0
                ? input.debitLines.map((line) => ({
                    code: line.code,
                    debit: line.amount,
                  }))
                : [
                    {
                      code: appliedAllocations.some(
                        (allocation) => allocation.targetType === "advance",
                      )
                        ? ACCOUNT.advances
                        : input.expenseAccountCode ?? ACCOUNT.payable,
                      debit: amount,
                    },
                  ]),
              { code: tenderAccount(input.method), credit: amount },
            ],
    },
    session,
  );

  const payment: PaymentDoc = {
    _id: paymentId,
    businessId: input.businessId,
    number,
    partyId: party?._id ?? null,
    partyName: party?.name ?? (input.direction === "in" ? "Customer" : "Supplier"),
    direction: input.direction,
    amount,
    method: input.method,
    kind: input.kind ?? (input.direction === "in" ? "receipt" : "payment"),
    classification:
      input.kind === "deposit"
        ? "refundable_deposit"
        : input.kind === "refund"
          ? "other"
          : input.direction === "out"
            ? appliedAllocations.some(
                (allocation) => allocation.targetType === "purchase",
              )
              ? "invoice_payment"
              : "supplier_advance"
            : appliedAllocations.some(
                  (allocation) => allocation.targetType === "sale",
                )
              ? "invoice_payment"
              : advanceTotal > 0
                ? "customer_advance"
                : "other",
    allocations: appliedAllocations,
    unallocatedAmount: input.direction === "in" ? advanceTotal : 0,
    providerReference: input.providerReference ?? "",
    refundOf: input.refundOf ?? null,
    reconciledAt: null,
    reconciledBy: null,
    reconciliationNote: "",
    referenceType: input.referenceType ?? "manual",
    referenceId: input.referenceId ?? null,
    note: input.note ?? "",
    date: now,
    createdAt: now,
    createdBy: input.userId,
  };
  await payments.insertOne(payment, { session });

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: `payment.${input.direction === "in" ? "receive" : "pay"}`,
    targetType: "payment",
    targetId: paymentId,
    meta: {
      number,
      amount,
      method: input.method,
      applied: receivableApplied,
      unallocated: advanceTotal,
    },
    session,
  });

  return { payment, applied: receivableApplied, unallocated: advanceTotal };
}

/** Transactional wrapper for callers that are not already in a session. */
export async function postPayment(
  input: PostPaymentInput,
): Promise<PostPaymentResult> {
  return withTransaction((session) => postPaymentInSession(input, session));
}

/** Applies a customer's unallocated credit to an open invoice. No cash moves. */
export async function applyAdvanceToInvoice(input: {
  businessId: string;
  paymentId: string;
  saleId: string;
  amount: number;
  userId: string;
  userRole: UserRole;
}): Promise<PaymentDoc> {
  return withTransaction(async (session) => {
    const { parties, payments, sales } = await collections();
    const payment = await payments.findOne(
      { _id: input.paymentId, businessId: input.businessId },
      { session },
    );
    if (!payment) throw new Error("Payment not found.");
    const available = payment.unallocatedAmount ?? 0;
    const amount = Math.round(input.amount);
    if (amount <= 0 || amount > available) {
      throw new Error("Enter an amount up to the unallocated credit.");
    }

    const sale = await sales.findOne(
      { _id: input.saleId, businessId: input.businessId },
      { session },
    );
    if (!sale || sale.status !== "posted") throw new Error("Invoice not found.");
    if (sale.customerId !== payment.partyId) {
      throw new Error("That invoice belongs to a different customer.");
    }
    const due = Math.max(0, sale.total - sale.paidAmount);
    if (amount > due) {
      throw new Error("That is more than the invoice balance.");
    }

    await sales.updateOne(
      { _id: sale._id, businessId: input.businessId },
      { $inc: { paidAmount: amount } },
      { session },
    );
    if (payment.partyId) {
      await parties.updateOne(
        { _id: payment.partyId, businessId: input.businessId },
        { $inc: { balance: -amount }, $set: { updatedAt: new Date() } },
        { session },
      );
    }

    const allocation: PaymentAllocation = {
      targetType: "sale",
      targetId: sale._id,
      targetNumber: sale.invoiceNumber,
      amount,
    };
    await payments.updateOne(
      { _id: payment._id, businessId: input.businessId },
      {
        $inc: { unallocatedAmount: -amount },
        $push: { allocations: allocation },
      },
      { session },
    );

    await postJournal(
      {
        businessId: input.businessId,
        date: new Date(),
        memo: `Advance applied to ${sale.invoiceNumber}`,
        sourceType: "payment",
        sourceId: payment._id,
        lines: [
          { code: ACCOUNT.advances, debit: amount },
          { code: ACCOUNT.receivable, credit: amount },
        ],
      },
      session,
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "payment.apply_advance",
      targetType: "payment",
      targetId: payment._id,
      meta: { saleId: sale._id, amount },
      session,
    });

    return {
      ...payment,
      unallocatedAmount: available - amount,
      allocations: [...(payment.allocations ?? []), allocation],
    };
  });
}

/** Marks a payment as checked against a bank/wallet statement. */
export async function reconcilePayment(input: {
  businessId: string;
  paymentId: string;
  userId: string;
  userRole: UserRole;
  note: string;
}): Promise<void> {
  const { payments } = await collections();
  const now = new Date();
  const result = await payments.updateOne(
    { _id: input.paymentId, businessId: input.businessId },
    {
      $set: {
        reconciledAt: now,
        reconciledBy: input.userId,
        reconciliationNote: input.note,
      },
    },
  );
  if (result.matchedCount === 0) throw new Error("Payment not found.");

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "payment.reconcile",
    targetType: "payment",
    targetId: input.paymentId,
    meta: { note: input.note },
  });
}

/**
 * Refunds held customer credit. The original payment keeps its history; the
 * refund is a new numbered payment and the held amount is reduced.
 */
export async function refundUnallocatedPayment(input: {
  businessId: string;
  paymentId: string;
  amount: number;
  method: PaymentTender;
  note: string;
  userId: string;
  userRole: UserRole;
}): Promise<PaymentDoc> {
  return withTransaction(async (session) => {
    const { payments } = await collections();
    const original = await payments.findOne(
      { _id: input.paymentId, businessId: input.businessId },
      { session },
    );
    if (!original) throw new Error("Payment not found.");

    const available = original.unallocatedAmount ?? 0;
    const amount = Math.round(input.amount);
    if (amount <= 0 || amount > available) {
      throw new Error("Enter an amount up to the held advance.");
    }

    const result = await postPaymentInSession(
      {
        businessId: input.businessId,
        userId: input.userId,
        userRole: input.userRole,
        partyId: original.partyId,
        direction: "out",
        method: input.method,
        amount,
        debitLines: [{ code: ACCOUNT.advances, amount }],
        kind: "refund",
        referenceType: "manual",
        referenceId: original._id,
        refundOf: original._id,
        note: input.note || `Refund of advance ${original.number ?? ""}`,
      },
      session,
    );

    await payments.updateOne(
      { _id: original._id, businessId: input.businessId },
      { $inc: { unallocatedAmount: -amount } },
      { session },
    );

    return result.payment;
  });
}
