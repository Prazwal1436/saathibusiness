"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  field,
  isNextControlFlow,
  numberField,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { toPaisa } from "@/lib/money";
import {
  canManageFinance,
  canOverride,
  requireBusinessAccess,
} from "@/server/auth";
import {
  addAssetMaintenance,
  createFixedAsset,
  createLoan,
  payLoanInstallment,
  postDepreciation,
} from "@/server/assets";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}/assets`);
  revalidatePath(`/business/${businessId}/accounts`);
  revalidatePath(`/business/${businessId}/reports`);
}

function parseDate(raw: string): Date {
  if (!raw) return new Date();
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
  return date;
}

export async function createAssetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to manage assets." };
    }

    const doc = await createFixedAsset({
      businessId,
      userId: user._id,
      userRole: user.role,
      name: field(formData, "name", { min: 2, max: 100 }),
      category: optionalField(formData, "category").slice(0, 60) || "Equipment",
      purchaseDate: parseDate(optionalField(formData, "purchaseDate")),
      cost: toPaisa(optionalField(formData, "cost")),
      salvageValue: toPaisa(optionalField(formData, "salvageValue")),
      usefulLifeMonths: Math.max(1, Math.round(numberField(formData, "usefulLifeMonths", "Useful life", { min: 1, max: 1200, fallback: 60 }))),
      branchId: optionalField(formData, "branchId") || null,
      notes: optionalField(formData, "notes").slice(0, 300),
    });

    refresh(businessId);
    return { ok: true, message: `${doc.name} added to the asset register.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function postDepreciationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can post depreciation." };
    }

    const amount = await postDepreciation({
      businessId,
      assetId: field(formData, "assetId"),
      months: numberField(formData, "months", "Months", { min: 1, max: 120, fallback: 1 }),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: `Depreciation posted: ${(amount / 100).toFixed(2)}.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function addMaintenanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to update assets." };
    }

    await addAssetMaintenance({
      businessId,
      assetId: field(formData, "assetId"),
      description: field(formData, "description", { min: 2, max: 160 }),
      cost: toPaisa(optionalField(formData, "cost")),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: "Maintenance recorded." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function createLoanAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can manage loans." };
    }

    const doc = await createLoan({
      businessId,
      userId: user._id,
      userRole: user.role,
      lender: field(formData, "lender", { min: 2, max: 90 }),
      reference: optionalField(formData, "reference").slice(0, 60),
      principal: toPaisa(optionalField(formData, "principal")),
      interestRate: numberField(formData, "interestRate", "Interest rate", { min: 0, max: 100, fallback: 0 }),
      startDate: parseDate(optionalField(formData, "startDate")),
      tenureMonths: Math.round(numberField(formData, "tenureMonths", "Tenure", { min: 1, max: 600, fallback: 12 })),
      notes: optionalField(formData, "notes").slice(0, 300),
      accountId: optionalField(formData, "accountId") || null,
    });

    refresh(businessId);
    return {
      ok: true,
      message: `Loan from ${doc.lender} recorded (${doc.tenureMonths} installments).`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function payLoanAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can pay loans." };
    }

    await payLoanInstallment({
      businessId,
      loanId: field(formData, "loanId"),
      installmentId: field(formData, "installmentId"),
      accountId: field(formData, "accountId"),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: "Installment paid: principal and interest split in the books." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
