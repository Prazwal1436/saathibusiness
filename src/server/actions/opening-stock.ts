"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  isNextControlFlow,
  type ActionState,
} from "@/lib/actions";
import { toPaisa } from "@/lib/money";
import {
  openingReviewSchema,
  openingStockSchema,
  parseForm,
} from "@/lib/validation";
import {
  canManageFinance,
  canManageInventory,
  canOverride,
  hasBusinessPermission,
  requireBusinessAccess,
} from "@/server/auth";
import {
  recordOpeningStock,
  reviewOpeningStock,
} from "@/server/opening-stock";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}`);
  revalidatePath(`/business/${businessId}/opening-stock`);
  revalidatePath(`/business/${businessId}/inventory`);
}

export async function recordOpeningStockAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const input = parseForm(openingStockSchema, formData);
    const { user, membership } = await requireBusinessAccess(input.businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to record stock." };
    }

    const invoiceDate = input.invoiceDate
      ? new Date(`${input.invoiceDate}T00:00:00.000Z`)
      : null;
    if (invoiceDate && Number.isNaN(invoiceDate.getTime())) {
      return { error: "Enter a valid invoice date." };
    }

    const doc = await recordOpeningStock({
      businessId: input.businessId,
      userId: user._id,
      userRole: user.role,
      productId: input.productId,
      qty: input.qty,
      salePrice: toPaisa(input.salePrice || 0),
      documentedUnitCost: toPaisa(input.documentedCost),
      declaredUnitCost: toPaisa(input.declaredCost),
      taxRate: input.taxRate,
      supplierName: input.supplierName,
      invoiceNumber: input.invoiceNumber,
      invoiceDate,
      evidence: input.evidence,
      documentationStatus: input.documentationStatus,
      notes: input.notes,
    });

    refresh(input.businessId);
    return {
      ok: true,
      message: `${doc.reference} recorded. Review the documentation before any tax claim.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function reviewOpeningStockAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const input = parseForm(openingReviewSchema, formData);
    const { user, membership } = await requireBusinessAccess(input.businessId);

    if (input.action === "supplier_confirm") {
      if (!canManageInventory(membership) && !canManageFinance(membership)) {
        return { error: "You do not have permission to confirm suppliers." };
      }
    } else if (input.action === "accountant_review") {
      if (!hasBusinessPermission(membership, "accounting")) {
        return { error: "Only accounting access can review the books." };
      }
    } else if (!canOverride(membership)) {
      return {
        error:
          "Only a member with confidential financial access can approve, reject or decide tax eligibility.",
      };
    }

    await reviewOpeningStock({
      businessId: input.businessId,
      openingId: input.openingId,
      actorUserId: user._id,
      actorRole: user.role,
      action: input.action,
      taxEligibility:
        input.action === "tax_review" ? input.taxEligibility : undefined,
      correctedSupplierName: input.correctedSupplierName,
      correctedInvoiceNumber: input.correctedInvoiceNumber,
      correctedEvidence: input.correctedEvidence,
      note: input.note,
    });

    refresh(input.businessId);
    return { ok: true, message: "Review saved to the record's history." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
