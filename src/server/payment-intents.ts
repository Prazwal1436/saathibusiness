import "server-only";

import { randomBytes } from "node:crypto";
import { collections, newId } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import { formatPaisa } from "@/lib/money";
import type {
  PaymentIntentCallback,
  PaymentIntentDoc,
  UserRole,
} from "@/lib/types";
import { ACCOUNT, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { postPaymentInSession } from "@/server/payment-ledger";
import {
  buildQrPayload,
  fonepayPayload,
  isFonepayConfigured,
  verifyFonepaySignature,
} from "@/server/fonepay";

const EXPIRY_MINUTES = 15;

function newReference(): string {
  const year = new Date().getFullYear();
  return `FP-${year}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

export interface CreatePaymentIntentInput {
  businessId: string;
  saleId: string | null;
  partyId: string | null;
  amount: number;
  userId: string;
  userRole: UserRole;
  expiresInMinutes?: number;
}

/**
 * Creates a transaction-specific QR request. It never marks anything paid:
 * only a verified provider callback, or an explicit owner verification, can.
 */
export async function createPaymentIntent(
  input: CreatePaymentIntentInput,
): Promise<PaymentIntentDoc> {
  const amount = Math.round(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Enter an amount greater than zero.");
  }

  const { sales, paymentIntents } = await collections();
  if (input.saleId) {
    const sale = await sales.findOne({
      _id: input.saleId,
      businessId: input.businessId,
    });
    if (!sale || sale.status !== "posted") throw new Error("Invoice not found.");
    const due = sale.total - sale.paidAmount;
    if (amount > due) {
      throw new Error(
        `The QR amount cannot exceed the invoice balance (${formatPaisa(due)}).`,
      );
    }
  }

  const now = new Date();
  const reference = newReference();
  const expiresAt = new Date(
    now.getTime() + (input.expiresInMinutes ?? EXPIRY_MINUTES) * 60_000,
  );

  const doc: PaymentIntentDoc = {
    _id: await newId(),
    businessId: input.businessId,
    saleId: input.saleId,
    partyId: input.partyId,
    amount,
    reference,
    provider: isFonepayConfigured() ? "fonepay" : "manual",
    status: "pending",
    qrPayload: buildQrPayload({ reference, amount, expiresAt }),
    expiresAt,
    paidAt: null,
    settledAt: null,
    appliedAmount: 0,
    advanceAmount: 0,
    providerTransactionId: "",
    callbacks: [],
    refundedAmount: 0,
    notes: "",
    createdAt: now,
    createdBy: input.userId,
  };

  await paymentIntents.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "payment_intent.create",
    targetType: "payment_intent",
    targetId: doc._id,
    meta: {
      reference,
      amount,
      saleId: input.saleId,
      provider: doc.provider,
    },
  });

  return doc;
}

/** Lists requests for an invoice, marking stale pending ones expired first. */
export async function listPaymentIntents(
  businessId: string,
  saleId: string,
): Promise<PaymentIntentDoc[]> {
  const { paymentIntents } = await collections();
  const now = new Date();
  await paymentIntents.updateMany(
    { businessId, saleId, status: "pending", expiresAt: { $lt: now } },
    { $set: { status: "expired" } },
  );
  return paymentIntents
    .find({ businessId, saleId })
    .sort({ createdAt: -1 })
    .limit(20)
    .toArray();
}

export interface FonepayCallbackInput {
  reference: string;
  amount: number;
  transactionId: string;
  status: string;
  signature: string;
}

export interface CallbackResult {
  outcome: PaymentIntentCallback["outcome"];
  message: string;
}

/**
 * Handles a provider callback idempotently:
 * - bad signatures and unknown references are rejected
 * - duplicate callbacks are logged, never re-settled
 * - amount mismatches are rejected
 * - failures mark the request failed
 * - successes after expiry are recorded as late and require review
 */
export async function handleFonepayCallback(
  input: FonepayCallbackInput,
): Promise<CallbackResult> {
  const payload = fonepayPayload(
    input.reference,
    input.amount,
    input.transactionId,
    input.status,
  );
  if (!verifyFonepaySignature(payload, input.signature)) {
    return { outcome: "rejected", message: "Invalid signature." };
  }

  const { paymentIntents } = await collections();
  const intent = await paymentIntents.findOne({ reference: input.reference });
  if (!intent) {
    return { outcome: "rejected", message: "Unknown payment reference." };
  }

  const now = new Date();
  const base: Omit<PaymentIntentCallback, "outcome" | "note"> = {
    at: now,
    reference: input.reference,
    amount: input.amount,
    transactionId: input.transactionId,
    providerStatus: input.status,
  };

  if (intent.status === "paid" || intent.status === "refunded") {
    await paymentIntents.updateOne(
      { _id: intent._id },
      {
        $push: {
          callbacks: {
            ...base,
            outcome: "duplicate",
            note: `Ignored duplicate callback; request is already ${intent.status}.`,
          },
        },
      },
    );
    return { outcome: "duplicate", message: "Already processed." };
  }

  if (input.status !== "success") {
    await paymentIntents.updateOne(
      { _id: intent._id, status: { $in: ["pending", "expired"] } },
      {
        $set: { status: "failed" },
        $push: {
          callbacks: {
            ...base,
            outcome: "failed",
            note: "Provider reported a failed payment.",
          },
        },
      },
    );
    return { outcome: "failed", message: "Payment failed at the provider." };
  }

  if (input.amount !== intent.amount) {
    await paymentIntents.updateOne(
      { _id: intent._id },
      {
        $push: {
          callbacks: {
            ...base,
            outcome: "rejected",
            note: `Amount mismatch: expected ${intent.amount}, received ${input.amount}.`,
          },
        },
      },
    );
    return { outcome: "rejected", message: "Amount mismatch." };
  }

  const late = now > intent.expiresAt;
  const marked = await paymentIntents.findOneAndUpdate(
    { _id: intent._id, status: { $in: ["pending", "expired"] } },
    {
      $set: {
        status: "paid",
        paidAt: now,
        providerTransactionId: input.transactionId,
        ...(late
          ? { notes: "Late payment: paid after QR expiry, settle after review." }
          : {}),
      },
      $push: {
        callbacks: {
          ...base,
          outcome: late ? "late" : "accepted",
          note: late
            ? "Paid after expiry; not settled automatically."
            : "Verified provider callback.",
        },
      },
    },
    { returnDocument: "after" },
  );

  if (!marked) {
    return { outcome: "duplicate", message: "Already processed." };
  }

  if (late) {
    return {
      outcome: "late",
      message: "Late payment recorded; an owner must settle it.",
    };
  }

  await settlePaymentIntent({
    intentId: marked._id,
    userId: "system:fonepay-callback",
    userRole: "business_admin",
  });

  return { outcome: "accepted", message: "Payment verified and settled." };
}

/**
 * Applies a verified payment to its invoice and customer balance. Called from
 * the callback, or manually for a late/offline payment.
 */
export async function settlePaymentIntent(input: {
  intentId: string;
  userId: string;
  userRole: UserRole;
}): Promise<PaymentIntentDoc> {
  return withTransaction(async (session) => {
    const { paymentIntents } = await collections();
    const intent = await paymentIntents.findOne(
      { _id: input.intentId },
      { session },
    );
    if (!intent) throw new Error("Payment request not found.");
    if (intent.status !== "paid") {
      throw new Error("Only a verified paid request can be settled.");
    }
    if (intent.settledAt) throw new Error("This payment was already settled.");

    const now = new Date();
    const result = await postPaymentInSession(
      {
        businessId: intent.businessId,
        userId: input.userId,
        userRole: input.userRole,
        partyId: intent.partyId,
        direction: "in",
        method: "fonepay",
        amount: intent.amount,
        allocations: intent.saleId
          ? [{ targetType: "sale", targetId: intent.saleId, amount: intent.amount }]
          : [],
        kind: "receipt",
        referenceType: intent.saleId ? "sale" : "manual",
        referenceId: intent.saleId,
        providerReference: intent.providerTransactionId,
        note: `QR ${intent.reference}`,
        date: now,
      },
      session,
    );

    await paymentIntents.updateOne(
      { _id: intent._id },
      {
        $set: {
          settledAt: now,
          appliedAmount: result.applied,
          advanceAmount: result.unallocated,
        },
      },
      { session },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "payment_intent.settle",
      targetType: "payment_intent",
      targetId: intent._id,
      meta: {
        reference: intent.reference,
        amount: intent.amount,
        applied: result.applied,
        advance: result.unallocated,
        paymentId: result.payment._id,
      },
      session,
    });

    return {
      ...intent,
      settledAt: now,
      appliedAmount: result.applied,
      advanceAmount: result.unallocated,
    };
  });
}

/** Owner verification for an offline or late payment that the provider did not call back. */
export async function markPaymentIntentPaid(input: {
  businessId: string;
  intentId: string;
  userId: string;
  userRole: UserRole;
  transactionId: string;
  note: string;
}): Promise<PaymentIntentDoc> {
  const { paymentIntents } = await collections();
  const intent = await paymentIntents.findOne({
    _id: input.intentId,
    businessId: input.businessId,
  });
  if (!intent) throw new Error("Payment request not found.");
  if (intent.status !== "pending" && intent.status !== "expired") {
    throw new Error("Only a pending or expired request can be marked paid.");
  }

  const now = new Date();
  const marked = await paymentIntents.findOneAndUpdate(
    { _id: intent._id, status: intent.status },
    {
      $set: {
        status: "paid",
        paidAt: now,
        providerTransactionId: input.transactionId,
        notes: input.note,
      },
      $push: {
        callbacks: {
          at: now,
          reference: intent.reference,
          amount: intent.amount,
          transactionId: input.transactionId,
          providerStatus: "manual",
          outcome: "accepted",
          note: `Manually verified: ${input.note}`,
        },
      },
    },
    { returnDocument: "after" },
  );
  if (!marked) throw new Error("The request changed. Reload and try again.");

  return settlePaymentIntent({
    intentId: marked._id,
    userId: input.userId,
    userRole: input.userRole,
  });
}

/** Reverses a settled QR payment into the same accounts. */
export async function refundPaymentIntent(input: {
  businessId: string;
  intentId: string;
  userId: string;
  userRole: UserRole;
  reason: string;
}): Promise<PaymentIntentDoc> {
  return withTransaction(async (session) => {
    const { parties, paymentIntents, payments, sales } = await collections();
    const intent = await paymentIntents.findOne(
      { _id: input.intentId, businessId: input.businessId },
      { session },
    );
    if (!intent) throw new Error("Payment request not found.");
    if (!intent.settledAt || intent.status !== "paid") {
      throw new Error("Only a settled payment can be refunded.");
    }
    if (intent.refundedAmount >= intent.amount) {
      throw new Error("This payment was already refunded.");
    }

    if (intent.saleId) {
      const sale = await sales.findOne(
        { _id: intent.saleId, businessId: input.businessId },
        { session },
      );
      if (sale?.status === "void") {
        throw new Error(
          "The invoice was voided. Use its credit note instead of a QR refund.",
        );
      }
    }

    const now = new Date();
    const applied = intent.appliedAmount;
    const advance = intent.advanceAmount;
    const amount = applied + advance;

    await postJournal(
      {
        businessId: input.businessId,
        date: now,
        memo: `Refund Fonepay QR ${intent.reference}`,
        sourceType: "payment",
        sourceId: intent._id,
        lines: [
          ...(applied > 0 ? [{ code: ACCOUNT.receivable, debit: applied }] : []),
          ...(advance > 0 ? [{ code: ACCOUNT.advances, debit: advance }] : []),
          { code: ACCOUNT.bank, credit: amount },
        ],
      },
      session,
    );

    if (intent.saleId && applied > 0) {
      await sales.updateOne(
        { _id: intent.saleId, businessId: input.businessId },
        { $inc: { paidAmount: -applied } },
        { session },
      );
    }
    if (intent.partyId && amount > 0) {
      await parties.updateOne(
        { _id: intent.partyId, businessId: input.businessId },
        { $inc: { balance: amount }, $set: { updatedAt: now } },
        { session },
      );
    }

    const partyName = intent.partyId
      ? (
          await parties.findOne(
            { _id: intent.partyId, businessId: input.businessId },
            { session },
          )
        )?.name ?? "Customer"
      : "Customer";
    await payments.insertOne(
      {
        _id: await newId(),
        businessId: input.businessId,
        partyId: intent.partyId,
        partyName,
        direction: "out",
        amount,
        method: "fonepay",
        referenceType: intent.saleId ? "sale" : "manual",
        referenceId: intent.saleId,
        note: `Refund QR ${intent.reference}: ${input.reason}`,
        date: now,
        createdAt: now,
        createdBy: input.userId,
      },
      { session },
    );

    await paymentIntents.updateOne(
      { _id: intent._id },
      {
        $set: {
          status: "refunded",
          refundedAmount: intent.refundedAmount + amount,
          notes: input.reason,
        },
      },
      { session },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "payment_intent.refund",
      targetType: "payment_intent",
      targetId: intent._id,
      meta: { reference: intent.reference, amount, reason: input.reason },
      session,
    });

    return {
      ...intent,
      status: "refunded",
      refundedAmount: intent.refundedAmount + amount,
      notes: input.reason,
    };
  });
}
