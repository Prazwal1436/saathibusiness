"use server";

import { revalidatePath } from "next/cache";
import { collections, newId } from "@/lib/collections";
import {
  errorMessage,
  field,
  isNextControlFlow,
  numberField,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import type { TaxRuleDoc } from "@/lib/types";
import { canOverride, requireBusinessAccess } from "@/server/auth";
import { recordAudit } from "@/server/audit";

/**
 * Stores a new version of a tax rule. Rules are never edited in place: a new
 * effective-dated version is added, so historical transactions keep the rate
 * that applied on their date.
 */
export async function createTaxRuleAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can manage tax rules." };
    }

    const code = field(formData, "code", { min: 1, max: 40 }).toUpperCase();
    const kindRaw = optionalField(formData, "kind");
    const kind = (["vat", "tds", "threshold"] as const).includes(
      kindRaw as "vat",
    )
      ? (kindRaw as "vat" | "tds" | "threshold")
      : "vat";
    const rate = numberField(formData, "rate", "Rate", { min: 0, max: 100 });

    const effectiveFromRaw = field(formData, "effectiveFrom");
    const effectiveFrom = new Date(`${effectiveFromRaw}T00:00:00.000Z`);
    if (Number.isNaN(effectiveFrom.getTime())) {
      return { error: "Enter a valid effective date." };
    }

    const { taxRules } = await collections();
    const now = new Date();
    const doc: TaxRuleDoc = {
      _id: await newId(),
      businessId,
      code,
      name: optionalField(formData, "name").slice(0, 80) || code,
      kind,
      rate,
      effectiveFrom,
      effectiveTo: null,
      source: optionalField(formData, "source").slice(0, 300),
      notes: optionalField(formData, "notes").slice(0, 500),
      verified: formData.get("verified") === "on",
      createdAt: now,
      createdBy: user._id,
    };
    await taxRules.insertOne(doc);

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "tax_rule.create",
      targetType: "tax_rule",
      targetId: doc._id,
      meta: { code, kind, rate, effectiveFrom: effectiveFromRaw, verified: doc.verified },
    });

    revalidatePath(`/business/${businessId}/tax`);
    revalidatePath(`/business/${businessId}/kharid-bivaran`);
    return {
      ok: true,
      message: `${code} ${rate}% saved from ${effectiveFromRaw}. Earlier transactions keep their old rate.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
