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
import { canOverride, canPostDocuments, requireBusinessAccess } from "@/server/auth";
import {
  createPaymentIntent,
  markPaymentIntentPaid,
  refundPaymentIntent,
} from "@/server/payment-intents";

function refresh(businessId: string, saleId: string) {
  revalidatePath(`/business/${businessId}/sales/${saleId}`);
  revalidatePath(`/business/${businessId}/sales`);
  revalidatePath(`/business/${businessId}`);
}

export async function createPaymentIntentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const saleId = field(formData, "saleId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to create payment requests." };
    }

    const amount = toPaisa(optionalField(formData, "amount"));
    const partyId = optionalField(formData, "partyId") || null;

    const intent = await createPaymentIntent({
      businessId,
      saleId,
      partyId,
      amount,
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId, saleId);
    return {
      ok: true,
      message: `Payment QR ${intent.reference} created (${intent.provider === "fonepay" ? "Fonepay" : "offline reference"}).`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function markPaymentIntentPaidAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const saleId = field(formData, "saleId");
    const intentId = field(formData, "intentId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return {
        error:
          "Only a member with confidential financial access can verify a payment.",
      };
    }

    await markPaymentIntentPaid({
      businessId,
      intentId,
      userId: user._id,
      userRole: user.role,
      transactionId: optionalField(formData, "transactionId").slice(0, 80),
      note: optionalField(formData, "note").slice(0, 300) || "Verified by owner",
    });

    refresh(businessId, saleId);
    return { ok: true, message: "Payment verified and applied." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function refundPaymentIntentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const saleId = field(formData, "saleId");
    const intentId = field(formData, "intentId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return {
        error:
          "Only a member with confidential financial access can refund a payment.",
      };
    }

    await refundPaymentIntent({
      businessId,
      intentId,
      userId: user._id,
      userRole: user.role,
      reason: optionalField(formData, "reason").slice(0, 300) || "Refund requested",
    });

    refresh(businessId, saleId);
    return { ok: true, message: "Refund posted and balances reversed." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
