"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  field,
  isNextControlFlow,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { canPostDocuments, requireBusinessAccess } from "@/server/auth";
import { parseLineForm } from "@/server/documents";
import {
  convertQuotation,
  createQuotation,
  decideQuotation,
} from "@/server/quotations";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}/quotations`);
  revalidatePath(`/business/${businessId}/orders`);
  revalidatePath(`/business/${businessId}/projects`);
  revalidatePath(`/business/${businessId}/services`);
}

function parseDate(raw: string): Date | null {
  if (!raw) return null;
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
  return date;
}

export async function createQuotationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to prepare quotations." };
    }

    const rawLines = parseLineForm(formData);
    if (rawLines.length === 0) return { error: "Add at least one item." };

    const doc = await createQuotation({
      businessId,
      userId: user._id,
      userRole: user.role,
      customerId: optionalField(formData, "customerId") || null,
      rawLines,
      validUntil: parseDate(optionalField(formData, "validUntil")),
      paymentTerms: optionalField(formData, "paymentTerms").slice(0, 240),
      expectedDeliveryAt: parseDate(optionalField(formData, "expectedDeliveryAt")),
      specifications: optionalField(formData, "specifications").slice(0, 1000),
      notes: optionalField(formData, "notes").slice(0, 300),
    });

    refresh(businessId);
    return {
      ok: true,
      message: `Quotation ${doc.quotationNumber} prepared. No stock or revenue was posted.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function quotationDecisionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const quotationId = field(formData, "quotationId");
    const approved = optionalField(formData, "decision") !== "reject";
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to update quotations." };
    }

    await decideQuotation({
      businessId,
      quotationId,
      approved,
      note: optionalField(formData, "note").slice(0, 300),
      userId: user._id,
      userRole: user.role,
    });
    refresh(businessId);
    return { ok: true, message: approved ? "Quotation marked approved." : "Quotation marked rejected." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function convertQuotationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const quotationId = field(formData, "quotationId");
    const targetRaw = optionalField(formData, "target");
    const target =
      targetRaw === "project"
        ? "project"
        : targetRaw === "service_contract"
          ? "service_contract"
          : "order";

    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to convert quotations." };
    }

    const result = await convertQuotation({
      businessId,
      quotationId,
      target,
      userId: user._id,
      userRole: user.role,
    });
    refresh(businessId);
    return { ok: true, message: result.message };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
