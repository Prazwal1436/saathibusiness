"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  isNextControlFlow,
  type ActionState,
} from "@/lib/actions";
import { toPaisa } from "@/lib/money";
import {
  missingBillSchema,
  missingBillUpdateSchema,
  parseForm,
} from "@/lib/validation";
import {
  canManageInventory,
  canOverride,
  hasBusinessPermission,
  requireBusinessAccess,
} from "@/server/auth";
import {
  createMissingBillCase,
  updateMissingBillCase,
} from "@/server/missing-bills";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}`);
  revalidatePath(`/business/${businessId}/missing-bills`);
}

function parseDate(raw: string): Date | null {
  if (!raw) return null;
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
  return date;
}

export async function createMissingBillAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const input = parseForm(missingBillSchema, formData);
    const { user, membership } = await requireBusinessAccess(input.businessId);
    if (
      !hasBusinessPermission(membership, "purchases") &&
      !canManageInventory(membership)
    ) {
      return { error: "You do not have permission to declare these goods." };
    }

    const doc = await createMissingBillCase({
      businessId: input.businessId,
      userId: user._id,
      userRole: user.role,
      productId: input.productId,
      productName: input.productName,
      qty: input.qty,
      estimatedUnitCost: toPaisa(input.estimatedCost),
      purchasePeriodFrom: parseDate(input.periodFrom),
      purchasePeriodTo: parseDate(input.periodTo),
      supplierName: input.supplierName,
      supplierContact: input.supplierContact,
      khataReference: input.khataReference,
      paymentEvidence: input.paymentEvidence,
      deliveryReceipt: input.deliveryReceipt,
      otherEvidence: input.otherEvidence,
      notes: input.notes,
    });

    refresh(input.businessId);
    return {
      ok: true,
      message: `${doc.reference} declared. No purchase or invoice was created.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function updateMissingBillAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const input = parseForm(missingBillUpdateSchema, formData);
    const { user, membership } = await requireBusinessAccess(input.businessId);

    if (
      input.action === "request_invoice" ||
      input.action === "supplier_response"
    ) {
      if (
        !hasBusinessPermission(membership, "purchases") &&
        !canManageInventory(membership)
      ) {
        return { error: "You do not have permission to update this case." };
      }
    } else if (input.action === "escalate") {
      if (
        !hasBusinessPermission(membership, "accounting") &&
        !canOverride(membership)
      ) {
        return { error: "Only accounting or financial access can escalate." };
      }
    } else if (!canOverride(membership)) {
      return {
        error:
          "Only a member with confidential financial access can resolve or reopen a case.",
      };
    }

    await updateMissingBillCase({
      businessId: input.businessId,
      caseId: input.caseId,
      actorUserId: user._id,
      actorRole: user.role,
      action: input.action,
      resolution: input.resolution,
      receivedInvoiceNumber: input.receivedInvoiceNumber,
      receivedInvoiceDate: parseDate(input.receivedInvoiceDate),
      taxEligibility: input.taxEligibility,
      note: input.note,
    });

    refresh(input.businessId);
    return { ok: true, message: "Case updated. The history is kept." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
