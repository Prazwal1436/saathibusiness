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
  canPostDocuments,
  hasBusinessPermission,
  requireBusinessAccess,
} from "@/server/auth";
import {
  requestNetworkLink,
  respondToLink,
  respondToSharedInvoice,
  shareSale,
} from "@/server/network";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}/network`);
  revalidatePath(`/business/${businessId}`);
}

export async function requestLinkAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!hasBusinessPermission(membership, "settings") && !hasBusinessPermission(membership, "financials")) {
      return { error: "You do not have permission to manage network links." };
    }

    const doc = await requestNetworkLink({
      businessId,
      targetSlug: field(formData, "targetSlug", { min: 2, max: 60 }),
      note: optionalField(formData, "note").slice(0, 300),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: `Link request sent to ${doc.targetName}.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function respondLinkAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const linkId = field(formData, "linkId");
    const accept = optionalField(formData, "decision") !== "decline";
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!hasBusinessPermission(membership, "settings") && !hasBusinessPermission(membership, "financials")) {
      return { error: "You do not have permission to manage network links." };
    }

    await respondToLink({ linkId, businessId, accept, userId: user._id, userRole: user.role });
    refresh(businessId);
    return { ok: true, message: accept ? "Link accepted." : "Link declined." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function shareSaleAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to share invoices." };
    }

    const doc = await shareSale({
      businessId,
      linkId: field(formData, "linkId"),
      saleId: field(formData, "saleId"),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: `Shared as ${doc.reference}. The receiver must verify it.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function respondSharedAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const sharedId = field(formData, "sharedId");
    const accept = optionalField(formData, "decision") !== "dispute";
    const note = optionalField(formData, "note").slice(0, 300);

    const { user, membership } = await requireBusinessAccess(businessId);
    if (accept && !hasBusinessPermission(membership, "purchases")) {
      return { error: "Accepting a shared invoice needs Purchases access." };
    }
    if (!accept && !hasBusinessPermission(membership, "purchases") && !canPostDocuments(membership)) {
      return { error: "You do not have permission to respond to this invoice." };
    }

    const purchaseId = await respondToSharedInvoice({
      businessId,
      sharedId,
      accept,
      note,
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    revalidatePath(`/business/${businessId}/purchases`);
    revalidatePath(`/business/${businessId}/inventory`);
    return {
      ok: true,
      message: accept
        ? `Accepted. Purchase ${purchaseId ? purchaseId.slice(-6) : ""} created in your books.`
        : "Dispute sent back to the supplier with your note.",
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
