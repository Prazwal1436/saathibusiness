"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  errorMessage,
  field,
  isNextControlFlow,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { toPaisa } from "@/lib/money";
import { canOverride, canPostDocuments, requireBusinessAccess } from "@/server/auth";
import { parseLineForm } from "@/server/documents";
import { createSale, voidSale } from "@/server/sales";
import type { PaymentMethod } from "@/lib/types";

const PAYMENT_METHODS: PaymentMethod[] = [
  "cash",
  "bank",
  "qr",
  "wallet",
  "fonepay",
  "credit",
];

export async function createSaleAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to issue invoices." };
    }

    const rawLines = parseLineForm(formData);
    if (rawLines.length === 0) return { error: "Add at least one item to the bill." };

    const methodRaw = optionalField(formData, "paymentMethod");
    const paymentMethod = (PAYMENT_METHODS as string[]).includes(methodRaw)
      ? (methodRaw as PaymentMethod)
      : "cash";
    const paidRaw = optionalField(formData, "paidAmount");
    const customerId = optionalField(formData, "customerId") || null;

    const splitMethods = formData.getAll("splitMethod").map(String);
    const splitAmounts = formData.getAll("splitAmount").map(String);
    const paymentSplits = splitMethods
      .map((method, index) => ({
        method: (PAYMENT_METHODS as string[]).includes(method)
          ? (method as PaymentMethod)
          : ("cash" as PaymentMethod),
        amount: toPaisa(splitAmounts[index] ?? ""),
      }))
      .filter((split) => split.amount > 0);

    const sale = await createSale({
      businessId,
      branchId: optionalField(formData, "branchId") || null,
      userId: user._id,
      userRole: user.role,
      customerId,
      rawLines,
      paymentMethod,
      paymentSplits: paymentSplits.length > 0 ? paymentSplits : undefined,
      paidAmount: paidRaw ? toPaisa(paidRaw) : undefined,
      notes: optionalField(formData, "notes").slice(0, 240),
    });

    revalidatePath(`/business/${businessId}`);
    revalidatePath(`/business/${businessId}/sales`);
    revalidatePath(`/business/${businessId}/inventory`);
    redirect(`/business/${businessId}/sales/${sale._id}`);
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function voidSaleAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const saleId = String(formData.get("saleId") ?? "");
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!canOverride(membership)) return;

  const reason =
    String(formData.get("reason") ?? "").trim().slice(0, 300) ||
    "Voided by an authorized member";

  await voidSale(businessId, saleId, user._id, user.role, reason);

  revalidatePath(`/business/${businessId}`);
  revalidatePath(`/business/${businessId}/sales`);
  revalidatePath(`/business/${businessId}/sales/${saleId}`);
  revalidatePath(`/business/${businessId}/inventory`);
  revalidatePath(`/business/${businessId}/finance`);
}
