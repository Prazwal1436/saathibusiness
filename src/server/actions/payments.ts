"use server";

import { revalidatePath } from "next/cache";
import { collections, newId } from "@/lib/collections";
import {
  errorMessage,
  field,
  isNextControlFlow,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { toPaisa } from "@/lib/money";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { canManageFinance, requireBusinessAccess } from "@/server/auth";
import { recordAudit } from "@/server/audit";
import {
  applyAdvanceToInvoice,
  postPayment,
  reconcilePayment,
  refundUnallocatedPayment,
} from "@/server/payment-ledger";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}`);
  revalidatePath(`/business/${businessId}/payments`);
  revalidatePath(`/business/${businessId}/finance`);
  revalidatePath(`/business/${businessId}/parties`);
}

export async function recordPaymentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to record payments." };
    }

    const partyId = field(formData, "partyId");
    const direction = optionalField(formData, "direction") === "out" ? "out" : "in";
    const methodRaw = optionalField(formData, "method");
    const method = (["cash", "bank", "qr", "wallet", "fonepay"] as const).includes(
      methodRaw as "cash",
    )
      ? (methodRaw as "cash" | "bank" | "qr" | "wallet" | "fonepay")
      : "cash";
    const amount = toPaisa(optionalField(formData, "amount"));
    if (amount <= 0) return { error: "Enter an amount greater than zero." };

    const saleId = optionalField(formData, "saleId") || null;

    const { payment } = await postPayment({
      businessId,
      userId: user._id,
      userRole: user.role,
      partyId,
      direction,
      method,
      amount,
      allocations: saleId
        ? [{ targetType: "sale", targetId: saleId, amount }]
        : [],
      referenceType: saleId ? "sale" : "manual",
      referenceId: saleId,
      note: optionalField(formData, "note").slice(0, 200),
    });

    refresh(businessId);
    return {
      ok: true,
      message: `${direction === "in" ? "Receipt" : "Payment"} ${payment.number ?? ""} of NPR ${(amount / 100).toFixed(2)} recorded.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function recordExpenseAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to record expenses." };
    }

    const amount = toPaisa(optionalField(formData, "amount"));
    if (amount <= 0) return { error: "Enter an amount greater than zero." };
    const category = optionalField(formData, "category").slice(0, 80) || "Operating expense";
    const methodRaw = optionalField(formData, "method");
    const method = methodRaw === "bank" || methodRaw === "qr" ? "bank" : "cash";
    const note = optionalField(formData, "note").slice(0, 200);
    const now = new Date();

    const { payments } = await collections();
    await payments.insertOne({
      _id: await newId(),
      businessId,
      partyId: null,
      partyName: category,
      direction: "out",
      amount,
      method,
      referenceType: "manual",
      referenceId: null,
      note: note || category,
      date: now,
      createdAt: now,
      createdBy: user._id,
    });

    await ensureChartOfAccounts(businessId);
    await postJournal({
      businessId,
      date: now,
      memo: `Expense: ${category}${note ? ` (${note})` : ""}`,
      sourceType: "expense",
      sourceId: await newId(),
      lines: [
        { code: ACCOUNT.expenses, debit: amount },
        { code: method === "cash" ? ACCOUNT.cash : ACCOUNT.bank, credit: amount },
      ],
    });

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "expense.record",
      targetType: "expense",
      targetId: category,
      meta: { amount, method },
    });

    refresh(businessId);
    return { ok: true, message: `Expense of NPR ${(amount / 100).toFixed(2)} recorded.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

/**
 * One payment allocated across several open invoices (customer sales or
 * supplier purchases). This is what prevents duplicate outstanding balances:
 * each invoice's paid amount is capped by its own due, in the shared ledger.
 */
export async function settleAccountAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const partyId = field(formData, "partyId");
    const direction = optionalField(formData, "direction") === "out" ? "out" : "in";
    const targetType: "sale" | "purchase" =
      optionalField(formData, "targetType") === "purchase" ? "purchase" : "sale";
    const methodRaw = optionalField(formData, "method");
    const method = (["cash", "bank", "qr", "wallet", "fonepay"] as const).includes(
      methodRaw as "cash",
    )
      ? (methodRaw as "cash" | "bank" | "qr" | "wallet" | "fonepay")
      : "cash";

    const targetIds = formData.getAll("allocationTargetId").map(String);
    const amounts = formData.getAll("allocationAmount").map(String);
    const allocations = targetIds
      .map((targetId, index) => ({
        targetType,
        targetId,
        amount: toPaisa(amounts[index] ?? ""),
      }))
      .filter((allocation) => allocation.targetId && allocation.amount > 0);

    if (allocations.length === 0) {
      return { error: "Enter an amount against at least one invoice." };
    }
    const amount = allocations.reduce((sum, allocation) => sum + allocation.amount, 0);

    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to settle accounts." };
    }

    const { payment } = await postPayment({
      businessId,
      userId: user._id,
      userRole: user.role,
      partyId,
      direction,
      method,
      amount,
      allocations,
      kind: direction === "in" ? "receipt" : "payment",
      referenceType: targetType,
      referenceId: allocations.length === 1 ? allocations[0].targetId : null,
      note: optionalField(formData, "note").slice(0, 200),
    });

    refresh(businessId);
    revalidatePath(`/business/${businessId}/parties/${partyId}`);
    return {
      ok: true,
      message: `${payment.number ?? "Payment"} posted for NPR ${(amount / 100).toFixed(2)} across ${allocations.length} invoice${allocations.length === 1 ? "" : "s"}.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function reconcilePaymentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const paymentId = field(formData, "paymentId");
    const note = optionalField(formData, "note").slice(0, 200);

    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to reconcile payments." };
    }

    await reconcilePayment({
      businessId,
      paymentId,
      userId: user._id,
      userRole: user.role,
      note,
    });

    revalidatePath(`/business/${businessId}/payments`);
    revalidatePath(`/business/${businessId}/payments/${paymentId}`);
    return { ok: true, message: "Payment marked reconciled." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function applyAdvanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const paymentId = field(formData, "paymentId");
    const saleId = field(formData, "saleId");
    const amount = toPaisa(optionalField(formData, "amount"));
    if (amount <= 0) return { error: "Enter an amount greater than zero." };

    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to apply advances." };
    }

    await applyAdvanceToInvoice({
      businessId,
      paymentId,
      saleId,
      amount,
      userId: user._id,
      userRole: user.role,
    });

    revalidatePath(`/business/${businessId}/payments`);
    revalidatePath(`/business/${businessId}/payments/${paymentId}`);
    revalidatePath(`/business/${businessId}/sales/${saleId}`);
    return { ok: true, message: "Advance applied to the invoice." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function refundAdvanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const paymentId = field(formData, "paymentId");
    const amount = toPaisa(optionalField(formData, "amount"));
    const methodRaw = optionalField(formData, "method");
    const method = (["cash", "bank", "qr", "wallet", "fonepay"] as const).includes(
      methodRaw as "cash",
    )
      ? (methodRaw as "cash" | "bank" | "qr" | "wallet" | "fonepay")
      : "cash";

    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to refund advances." };
    }

    const payment = await refundUnallocatedPayment({
      businessId,
      paymentId,
      amount,
      method,
      note: optionalField(formData, "note").slice(0, 200),
      userId: user._id,
      userRole: user.role,
    });

    revalidatePath(`/business/${businessId}/advances`);
    revalidatePath(`/business/${businessId}/payments`);
    return { ok: true, message: `Refund ${payment.number ?? ""} posted.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
