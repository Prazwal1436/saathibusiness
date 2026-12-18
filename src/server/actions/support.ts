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
import type { SupportRequestDoc } from "@/lib/types";
import { requireBusinessAccess } from "@/server/auth";
import { recordAudit } from "@/server/audit";

export async function createSupportRequestAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, business } = await requireBusinessAccess(businessId);

    const categoryRaw = optionalField(formData, "category");
    const category: SupportRequestDoc["category"] = (
      ["billing", "technical", "accounting", "access", "other"] as const
    ).includes(categoryRaw as "billing")
      ? (categoryRaw as SupportRequestDoc["category"])
      : "other";
    const priorityRaw = optionalField(formData, "priority");
    const priority: SupportRequestDoc["priority"] =
      priorityRaw === "high" ? "high" : priorityRaw === "low" ? "low" : "normal";

    const now = new Date();
    const doc: SupportRequestDoc = {
      _id: await newId(),
      businessId,
      businessName: business.name,
      subject: field(formData, "subject", { min: 2, max: 120 }),
      message: field(formData, "message", { min: 3, max: 2000 }),
      category,
      priority,
      status: "open",
      createdBy: user._id,
      createdAt: now,
      updatedAt: now,
      response: "",
      respondedBy: "",
      respondedAt: null,
    };

    const { supportRequests } = await collections();
    await supportRequests.insertOne(doc);

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "support.request",
      targetType: "support_request",
      targetId: doc._id,
      meta: { category, priority },
    });

    revalidatePath(`/business/${businessId}/support`);
    return {
      ok: true,
      message: "Request sent. The Saathi platform team will reply here.",
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
