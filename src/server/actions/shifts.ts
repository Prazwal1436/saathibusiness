"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  field,
  isNextControlFlow,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { formatPaisa, toPaisa } from "@/lib/money";
import { canPostDocuments, requireBusinessAccess } from "@/server/auth";
import { recordAudit } from "@/server/audit";
import { closeShift, openShift } from "@/server/shifts";

export async function openShiftAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to open a cashier shift." };
    }

    const openingFloat = toPaisa(optionalField(formData, "openingFloat"));
    const branchId = optionalField(formData, "branchId") || null;
    const shift = await openShift({
      businessId,
      branchId,
      userId: user._id,
      userName: user.name,
      openingFloat,
    });

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "shift.open",
      targetType: "cashier_shift",
      targetId: shift._id,
      meta: { openingFloat, branchId: shift.branchId },
    });

    revalidatePath(`/business/${businessId}/sales`);
    return {
      ok: true,
      message: `Shift opened with ${formatPaisa(openingFloat)} float.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function closeShiftAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const shiftId = field(formData, "shiftId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to close a cashier shift." };
    }

    const countedCash = toPaisa(optionalField(formData, "countedCash"));
    const notes = optionalField(formData, "notes").slice(0, 300);
    const shift = await closeShift({
      businessId,
      shiftId,
      userId: user._id,
      countedCash,
      notes,
    });

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "shift.close",
      targetType: "cashier_shift",
      targetId: shift._id,
      meta: {
        countedCash: shift.countedCash,
        expectedCash: shift.expectedCash,
        variance: shift.variance,
      },
    });

    revalidatePath(`/business/${businessId}/sales`);
    const variance = shift.variance ?? 0;
    return {
      ok: true,
      message:
        variance === 0
          ? "Shift closed. The drawer matches exactly."
          : `Shift closed. Variance ${formatPaisa(variance)} (${variance > 0 ? "over" : "short"}).`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
