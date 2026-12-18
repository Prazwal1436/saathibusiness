"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  field,
  isNextControlFlow,
  numberField,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { collections } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import { toPaisa } from "@/lib/money";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import {
  canOverride,
  canPostDocuments,
  requireBusinessAccess,
} from "@/server/auth";
import { recordAudit } from "@/server/audit";
import { parseLineForm } from "@/server/documents";
import { createPurchase, returnPurchase } from "@/server/purchases";
import type { PaymentMethod } from "@/lib/types";

const PAYMENT_METHODS: PaymentMethod[] = ["cash", "bank", "qr", "credit"];

function parseDateField(raw: string): Date | null {
  if (!raw) return null;
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
  return date;
}

export async function createPurchaseAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to record purchases." };
    }

    const rawLines = parseLineForm(formData);
    if (rawLines.length === 0) return { error: "Add at least one item to the purchase." };

    const methodRaw = optionalField(formData, "paymentMethod");
    const paymentMethod = (PAYMENT_METHODS as string[]).includes(methodRaw)
      ? (methodRaw as PaymentMethod)
      : "cash";
    const paidRaw = optionalField(formData, "paidAmount");

    const purchase = await createPurchase({
      businessId,
      branchId: optionalField(formData, "branchId") || null,
      userId: user._id,
      userRole: user.role,
      supplierId: optionalField(formData, "supplierId") || null,
      supplierName: optionalField(formData, "supplierName"),
      supplierPan: optionalField(formData, "supplierPan").slice(0, 40),
      supplierInvoiceNumber: field(formData, "supplierInvoiceNumber", { min: 1, max: 60 }),
      supplierInvoiceDate: parseDateField(optionalField(formData, "supplierInvoiceDate")),
      rawLines,
      paymentMethod,
      paidAmount: paidRaw ? toPaisa(paidRaw) : undefined,
      transportCost: toPaisa(optionalField(formData, "transportCost")),
      otherCharges: toPaisa(optionalField(formData, "otherCharges")),
      dueDate: parseDateField(optionalField(formData, "dueDate")),
      goodsType: optionalField(formData, "goodsType") === "imported" ? "imported" : "domestic",
      capitalGoods: formData.get("capitalGoods") === "on",
      inputVatEligible: optionalField(formData, "inputVatEligible") !== "no",
      notes: optionalField(formData, "notes").slice(0, 240),
    });

    revalidatePath(`/business/${businessId}`);
    revalidatePath(`/business/${businessId}/purchases`);
    revalidatePath(`/business/${businessId}/inventory`);
    return {
      ok: true,
      message: `Purchase ${purchase.invoiceNumber} recorded and stock updated.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

/** Reverses a whole posted purchase with stock, VAT, payable and journal. */
export async function returnPurchaseAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const purchaseId = field(formData, "purchaseId");
    const reason =
      optionalField(formData, "reason").slice(0, 200) || "Goods returned to supplier";

    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to return purchases." };
    }

    const doc = await returnPurchase({
      businessId,
      purchaseId,
      userId: user._id,
      userRole: user.role,
      reason,
    });

    revalidatePath(`/business/${businessId}`);
    revalidatePath(`/business/${businessId}/purchases`);
    revalidatePath(`/business/${businessId}/inventory`);
    return {
      ok: true,
      message: `Return ${doc.invoiceNumber} posted. Stock and supplier balance reversed.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

/**
 * Records TDS withheld on a supplier bill: payable down, TDS payable up. It is
 * a liability record, not a payment, and cannot be posted twice.
 */
export async function withholdTdsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const purchaseId = field(formData, "purchaseId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can withhold TDS." };
    }

    const rate = numberField(formData, "tdsRate", "TDS rate", { min: 0, max: 100 });
    const section = optionalField(formData, "tdsSection").slice(0, 30) || "TDS";

    const { purchases } = await collections();
    const purchase = await purchases.findOne({ _id: purchaseId, businessId });
    if (!purchase) return { error: "Purchase not found." };
    if (purchase.kind === "return") return { error: "Cannot withhold TDS on a return." };
    if (purchase.tdsPostedAt) return { error: "TDS was already withheld on this bill." };

    const base = purchase.taxableAmount ?? purchase.subtotal;
    const amount = Math.round((base * rate) / 100);
    if (amount <= 0) return { error: "The TDS amount is zero." };

    await withTransaction(async (session) => {
      await ensureChartOfAccounts(businessId, session);
      await postJournal(
        {
          businessId,
          date: new Date(),
          memo: `TDS ${section} on purchase ${purchase.invoiceNumber}`,
          sourceType: "purchase",
          sourceId: purchase._id,
          lines: [
            { code: ACCOUNT.payable, debit: amount },
            { code: ACCOUNT.tdsPayable, credit: amount },
          ],
        },
        session,
      );
      await purchases.updateOne(
        { _id: purchase._id, businessId, tdsPostedAt: null },
        {
          $set: {
            tdsRate: rate,
            tdsSection: section,
            tdsAmount: amount,
            tdsPostedAt: new Date(),
          },
        },
        { session },
      );
    });

    revalidatePath(`/business/${businessId}/purchases`);
    revalidatePath(`/business/${businessId}/kharid-bivaran`);
    revalidatePath(`/business/${businessId}/reports`);
    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "purchase.tds_withhold",
      targetType: "purchase",
      targetId: purchaseId,
      meta: { rate, section, amount },
    });
    return {
      ok: true,
      message: `TDS withheld: NPR ${(amount / 100).toFixed(2)} (${section} at ${rate}%).`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
