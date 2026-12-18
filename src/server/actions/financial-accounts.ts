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
import { canOverride, requireBusinessAccess } from "@/server/auth";
import {
  createFinancialAccount,
  postAccountEntry,
  recordAccountReconciliation,
  transferBetweenAccounts,
  type AccountEntryKind,
} from "@/server/financial-accounts";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}/accounts`);
  revalidatePath(`/business/${businessId}`);
  revalidatePath(`/business/${businessId}/reports`);
}

function parseDate(raw: string): Date {
  if (!raw) return new Date();
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
  return date;
}

export async function createFinancialAccountAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can add accounts." };
    }

    const typeRaw = optionalField(formData, "type");
    const type = (["cash", "bank", "wallet"] as const).includes(typeRaw as "cash")
      ? (typeRaw as "cash" | "bank" | "wallet")
      : "cash";

    const doc = await createFinancialAccount({
      businessId,
      userId: user._id,
      userRole: user.role,
      name: field(formData, "name", { min: 2, max: 80 }),
      type,
      branchId: optionalField(formData, "branchId") || null,
      bankName: optionalField(formData, "bankName").slice(0, 80),
      accountNumber: optionalField(formData, "accountNumber").slice(0, 60),
      walletProvider: optionalField(formData, "walletProvider").slice(0, 60),
      openingBalance: toPaisa(optionalField(formData, "openingBalance")),
    });

    refresh(businessId);
    return { ok: true, message: `${doc.name} added.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function transferAccountAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can move money." };
    }

    await transferBetweenAccounts({
      businessId,
      fromAccountId: field(formData, "fromAccountId"),
      toAccountId: field(formData, "toAccountId"),
      amount: toPaisa(optionalField(formData, "amount")),
      note: optionalField(formData, "note").slice(0, 200),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: "Transfer recorded. It is not income or expense." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function postAccountEntryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can post entries." };
    }

    const kindRaw = optionalField(formData, "kind");
    const allowed: AccountEntryKind[] = [
      "owner_investment",
      "owner_withdrawal",
      "bank_charge",
      "loan_received",
    ];
    const kind = allowed.includes(kindRaw as AccountEntryKind)
      ? (kindRaw as AccountEntryKind)
      : "owner_investment";

    await postAccountEntry({
      businessId,
      accountId: field(formData, "accountId"),
      kind,
      amount: toPaisa(optionalField(formData, "amount")),
      note: optionalField(formData, "note").slice(0, 200),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: "Entry posted to the account and the books." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function reconcileAccountAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can reconcile." };
    }

    const doc = await recordAccountReconciliation({
      businessId,
      accountId: field(formData, "accountId"),
      statementDate: parseDate(optionalField(formData, "statementDate")),
      statementBalance: toPaisa(optionalField(formData, "statementBalance")),
      note: optionalField(formData, "note").slice(0, 300),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return {
      ok: true,
      message:
        doc.difference === 0
          ? "Statement matches the books. Reconciled."
          : `Recorded. Difference ${(doc.difference / 100).toFixed(2)} still to explain.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
