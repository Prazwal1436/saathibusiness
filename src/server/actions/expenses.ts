"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  field,
  isNextControlFlow,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { toPaisa } from "@/lib/money";
import type { RecurringExpenseFrequency } from "@/lib/types";
import {
  canManageFinance,
  canOverride,
  requireBusinessAccess,
} from "@/server/auth";
import {
  approveExpense,
  createRecurringExpense,
  postDueRecurringExpenses,
  recordExpense,
  rejectExpense,
  toggleRecurringExpense,
} from "@/server/expenses";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}/expenses`);
  revalidatePath(`/business/${businessId}`);
  revalidatePath(`/business/${businessId}/reports`);
}

function parseDate(raw: string): Date {
  if (!raw) return new Date();
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
  return date;
}

const METHODS = ["cash", "bank", "qr", "wallet", "fonepay"] as const;

function parseMethod(raw: string): (typeof METHODS)[number] {
  return (METHODS as readonly string[]).includes(raw)
    ? (raw as (typeof METHODS)[number])
    : "cash";
}

export async function createExpenseAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to record expenses." };
    }

    const doc = await recordExpense({
      businessId,
      userId: user._id,
      userRole: user.role,
      branchId: optionalField(formData, "branchId") || null,
      category: optionalField(formData, "category").slice(0, 60) || "Operating expense",
      description: field(formData, "description", { min: 2, max: 160 }),
      amount: toPaisa(optionalField(formData, "amount")),
      method: parseMethod(optionalField(formData, "method")),
      date: parseDate(optionalField(formData, "date")),
      projectId: optionalField(formData, "projectId") || null,
      orderId: optionalField(formData, "orderId") || null,
      receiptReference: optionalField(formData, "receiptReference").slice(0, 300),
    });

    refresh(businessId);
    return {
      ok: true,
      message:
        doc.status === "pending_approval"
          ? "Expense submitted for approval. Nothing was posted yet."
          : "Expense posted to the books.",
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function approveExpenseAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const expenseId = field(formData, "expenseId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can approve expenses." };
    }

    await approveExpense({ businessId, expenseId, userId: user._id, userRole: user.role });
    refresh(businessId);
    return { ok: true, message: "Expense approved and posted." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function rejectExpenseAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const expenseId = field(formData, "expenseId");
    const reason = optionalField(formData, "reason").slice(0, 300) || "Rejected";
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can reject expenses." };
    }

    await rejectExpense({ businessId, expenseId, userId: user._id, userRole: user.role, reason });
    refresh(businessId);
    return { ok: true, message: "Expense rejected." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function createRecurringExpenseAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to schedule expenses." };
    }

    const frequencyRaw = optionalField(formData, "frequency");
    const allowed: RecurringExpenseFrequency[] = ["weekly", "monthly", "quarterly", "yearly"];
    const frequency = allowed.includes(frequencyRaw as RecurringExpenseFrequency)
      ? (frequencyRaw as RecurringExpenseFrequency)
      : "monthly";

    await createRecurringExpense({
      businessId,
      userId: user._id,
      userRole: user.role,
      branchId: optionalField(formData, "branchId") || null,
      category: optionalField(formData, "category").slice(0, 60) || "Operating expense",
      description: field(formData, "description", { min: 2, max: 160 }),
      amount: toPaisa(optionalField(formData, "amount")),
      method: parseMethod(optionalField(formData, "method")),
      frequency,
      nextDueAt: parseDate(optionalField(formData, "nextDueAt")),
    });

    refresh(businessId);
    return { ok: true, message: "Recurring expense scheduled." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function postRecurringExpensesAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to post expenses." };
    }

    const result = await postDueRecurringExpenses({
      businessId,
      userId: user._id,
      userRole: user.role,
    });
    refresh(businessId);
    return {
      ok: true,
      message: `${result.posted} recurring expense${result.posted === 1 ? "" : "s"} posted${result.pending ? `, ${result.pending} awaiting approval` : ""}.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function toggleRecurringExpenseAction(
  formData: FormData,
): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const templateId = String(formData.get("templateId") ?? "");
  const active = formData.get("active") === "on";
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!canManageFinance(membership)) return;

  await toggleRecurringExpense({
    businessId,
    templateId,
    active,
    userId: user._id,
    userRole: user.role,
  });
  refresh(businessId);
}
