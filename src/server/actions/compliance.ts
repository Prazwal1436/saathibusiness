"use server";

import { revalidatePath } from "next/cache";
import { collections, newId } from "@/lib/collections";
import {
  errorMessage,
  field,
  isNextControlFlow,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import type { ComplianceSubmissionDoc } from "@/lib/types";
import { canManageFinance, canOverride, requireBusinessAccess } from "@/server/auth";
import { recordAudit } from "@/server/audit";

function parseDate(raw: string, label: string): Date {
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (!raw || Number.isNaN(date.getTime())) {
    throw new Error(`Enter a valid ${label}.`);
  }
  return date;
}

export async function createComplianceEventAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to manage compliance reminders." };
    }

    const categoryRaw = optionalField(formData, "category");
    const category = (["vat", "renewal", "tax_payment", "other"] as const).includes(
      categoryRaw as "vat",
    )
      ? (categoryRaw as "vat" | "renewal" | "tax_payment" | "other")
      : "other";

    const { complianceEvents } = await collections();
    await complianceEvents.insertOne({
      _id: await newId(),
      businessId,
      title: field(formData, "title", { min: 2, max: 120 }),
      category,
      dueDate: parseDate(optionalField(formData, "dueDate"), "due date"),
      notes: optionalField(formData, "notes").slice(0, 300),
      status: "open",
      completedAt: null,
      createdAt: new Date(),
      createdBy: user._id,
    });

    revalidatePath(`/business/${businessId}/compliance`);
    return { ok: true, message: "Reminder added." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function completeComplianceEventAction(
  formData: FormData,
): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!canManageFinance(membership)) return;

  const { complianceEvents } = await collections();
  await complianceEvents.updateOne(
    { _id: eventId, businessId },
    { $set: { status: "done", completedAt: new Date() } },
  );
  await recordAudit({
    actorUserId: user._id,
    actorRole: user.role,
    action: "compliance.event_done",
    targetType: "compliance_event",
    targetId: eventId,
  });
  revalidatePath(`/business/${businessId}/compliance`);
}

/**
 * Records what happened on IRD's systems or a CBMS integration. Saathi never
 * reports a submission as accepted without a real reference.
 */
export async function recordSubmissionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can record submissions." };
    }

    const reportTypeRaw = optionalField(formData, "reportType");
    const reportType = (
      ["bikri_bivaran", "kharid_bivaran", "vat_return", "other"] as const
    ).includes(reportTypeRaw as "vat_return")
      ? (reportTypeRaw as ComplianceSubmissionDoc["reportType"])
      : "other";
    const statusRaw = optionalField(formData, "status");
    const status = (["submitted", "accepted", "rejected"] as const).includes(
      statusRaw as "submitted",
    )
      ? (statusRaw as "submitted" | "accepted" | "rejected")
      : "submitted";
    const reference = optionalField(formData, "reference").slice(0, 120);
    if (status === "accepted" && !reference) {
      return { error: "Enter IRD's acknowledgement reference for an accepted filing." };
    }

    const { complianceSubmissions } = await collections();
    await complianceSubmissions.insertOne({
      _id: await newId(),
      businessId,
      reportType,
      periodFrom: parseDate(optionalField(formData, "periodFrom"), "period start"),
      periodTo: parseDate(optionalField(formData, "periodTo"), "period end"),
      status,
      reference,
      note: optionalField(formData, "note").slice(0, 300),
      createdAt: new Date(),
      createdBy: user._id,
    });

    revalidatePath(`/business/${businessId}/compliance`);
    return { ok: true, message: "Official submission record saved." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
