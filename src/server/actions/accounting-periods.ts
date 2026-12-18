"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  field,
  isNextControlFlow,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import {
  canOverride,
  hasBusinessPermission,
  requireBusinessAccess,
} from "@/server/auth";
import type { MembershipDoc } from "@/lib/types";
import { closePeriod, reopenPeriod } from "@/server/periods";

function parseDate(raw: string, label: string): Date {
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (!raw || Number.isNaN(date.getTime())) {
    throw new Error(`Enter a valid ${label}.`);
  }
  return date;
}

function canManagePeriods(
  membership: Pick<MembershipDoc, "role" | "permissions">,
): boolean {
  return (
    canOverride(membership) ||
    hasBusinessPermission(membership, "accounting")
  );
}

export async function closePeriodAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManagePeriods(membership)) {
      return { error: "Only accounting or confidential financial access can close periods." };
    }

    const doc = await closePeriod({
      businessId,
      label: field(formData, "label", { min: 2, max: 80 }),
      fromDate: parseDate(optionalField(formData, "fromDate"), "start date"),
      toDate: parseDate(optionalField(formData, "toDate"), "end date"),
      userId: user._id,
      userRole: user.role,
    });

    revalidatePath(`/accountant`);
    revalidatePath(`/business/${businessId}/books`);
    return {
      ok: true,
      message: `Period “${doc.label}” closed. Posting into it is now blocked.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function reopenPeriodAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const periodId = field(formData, "periodId");
    const reason = optionalField(formData, "reason").slice(0, 300);
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManagePeriods(membership)) {
      return { error: "Only accounting or confidential financial access can reopen periods." };
    }

    await reopenPeriod({
      businessId,
      periodId,
      reason,
      userId: user._id,
      userRole: user.role,
    });

    revalidatePath(`/accountant`);
    revalidatePath(`/business/${businessId}/books`);
    return { ok: true, message: "Period reopened. The reason is in the audit trail." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
