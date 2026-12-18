"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  field,
  isNextControlFlow,
  type ActionState,
} from "@/lib/actions";
import { hasBusinessPermission, requireBusinessAccess } from "@/server/auth";
import {
  linkCustomerIdentity,
  unlinkCustomerIdentity,
} from "@/server/customer-identities";

export async function linkCustomerIdentityAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const partyId = field(formData, "partyId");
    const identityId = field(formData, "identityId", { min: 3, max: 40 });
    const applyBilling = formData.get("applyBilling") === "on";

    const { user, membership } = await requireBusinessAccess(businessId);
    if (!hasBusinessPermission(membership, "sales")) {
      return { error: "You do not have permission to manage customer details." };
    }

    const linked = await linkCustomerIdentity({
      businessId,
      partyId,
      identityId,
      applyBilling,
      userId: user._id,
      userRole: user.role,
    });

    revalidatePath(`/business/${businessId}/parties/${partyId}`);
    revalidatePath(`/business/${businessId}/khata`);
    return {
      ok: true,
      message: `Linked Saathi Customer ID ${linked.identityId} (${linked.displayName}).`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function unlinkCustomerIdentityAction(
  formData: FormData,
): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const partyId = String(formData.get("partyId") ?? "");
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!hasBusinessPermission(membership, "sales")) return;

  await unlinkCustomerIdentity({
    businessId,
    partyId,
    userId: user._id,
    userRole: user.role,
  });

  revalidatePath(`/business/${businessId}/parties/${partyId}`);
  revalidatePath(`/business/${businessId}/khata`);
}
