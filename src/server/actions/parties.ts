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
import { isEmail } from "@/lib/actions";
import { toPaisa } from "@/lib/money";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import {
  canPostDocuments,
  hasBusinessPermission,
  requireBusinessAccess,
} from "@/server/auth";
import { recordAudit } from "@/server/audit";
import type { PartyRole } from "@/lib/types";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}`);
  revalidatePath(`/business/${businessId}/parties`);
  revalidatePath(`/business/${businessId}/payments`);
  revalidatePath(`/business/${businessId}/sales/new`);
  revalidatePath(`/business/${businessId}/purchases/new`);
}

function parseRoles(formData: FormData): PartyRole[] {
  const value = optionalField(formData, "partyType");
  if (value === "supplier") return ["supplier"];
  if (value === "both") return ["customer", "supplier"];
  return ["customer"];
}

export async function createPartyAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to add contacts." };
    }

    const name = field(formData, "name", { min: 2, max: 90 });
    const phone = optionalField(formData, "phone").slice(0, 30);
    const email = optionalField(formData, "email").slice(0, 120);
    const address = optionalField(formData, "address").slice(0, 180);
    const pan = optionalField(formData, "pan").slice(0, 40);
    const roles = parseRoles(formData);
    if (email && !isEmail(email)) return { error: "Enter a valid email address." };

    const opening = toPaisa(optionalField(formData, "openingBalance"));
    const openingType =
      optionalField(formData, "openingType") === "payable" ? "payable" : "receivable";
    const balance =
      opening === 0 ? 0 : openingType === "receivable" ? opening : -opening;

    const now = new Date();
    const partyId = await newId();
    const { parties } = await collections();
    await parties.insertOne({
      _id: partyId,
      businessId,
      name,
      phone,
      email,
      address,
      pan,
      roles,
      balance,
      createdAt: now,
      updatedAt: now,
    });

    if (opening > 0) {
      await ensureChartOfAccounts(businessId);
      await postJournal({
        businessId,
        date: now,
        memo: `Opening balance: ${name}`,
        sourceType: "opening",
        sourceId: partyId,
        lines:
          openingType === "receivable"
            ? [
                { code: ACCOUNT.receivable, debit: opening },
                { code: ACCOUNT.equity, credit: opening },
              ]
            : [
                { code: ACCOUNT.equity, debit: opening },
                { code: ACCOUNT.payable, credit: opening },
              ],
      });
    }

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "party.create",
      targetType: "party",
      targetId: partyId,
      meta: { name, roles, opening, openingType },
    });
    refresh(businessId);
    return { ok: true, message: `${name} saved.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function updatePartyAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const partyId = field(formData, "partyId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to edit contacts." };
    }

    const name = field(formData, "name", { min: 2, max: 90 });
    const phone = optionalField(formData, "phone").slice(0, 30);
    const email = optionalField(formData, "email").slice(0, 120);
    const address = optionalField(formData, "address").slice(0, 180);
    const pan = optionalField(formData, "pan").slice(0, 40);
    const roles = parseRoles(formData);
    if (email && !isEmail(email)) return { error: "Enter a valid email address." };

    const { parties } = await collections();
    const result = await parties.updateOne(
      { _id: partyId, businessId },
      {
        $set: {
          name,
          phone,
          email,
          address,
          pan,
          roles,
          updatedAt: new Date(),
        },
      },
    );
    if (result.matchedCount === 0) return { error: "Contact not found." };

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "party.update",
      targetType: "party",
      targetId: partyId,
      meta: { name },
    });
    refresh(businessId);
    return { ok: true, message: "Contact updated." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

/** Supplier-specific profile: contact person, credit terms and notes. */
export async function updateSupplierTermsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const partyId = field(formData, "partyId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!hasBusinessPermission(membership, "purchases")) {
      return { error: "You do not have permission to edit supplier terms." };
    }

    const contactName = optionalField(formData, "contactName").slice(0, 90);
    const creditDays = numberField(formData, "creditDays", "Credit days", {
      min: 0,
      max: 365,
      fallback: 0,
    });
    const creditLimit = toPaisa(optionalField(formData, "creditLimit"));
    const supplierNotes = optionalField(formData, "supplierNotes").slice(0, 500);

    const { parties } = await collections();
    const result = await parties.updateOne(
      { _id: partyId, businessId },
      {
        $set: {
          contactName,
          creditDays,
          creditLimit,
          supplierNotes,
          updatedAt: new Date(),
        },
      },
    );
    if (result.matchedCount === 0) return { error: "Supplier not found." };

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "supplier.terms_update",
      targetType: "party",
      targetId: partyId,
      meta: { creditDays, creditLimit },
    });
    refresh(businessId);
    revalidatePath(`/business/${businessId}/parties/${partyId}`);
    return { ok: true, message: "Supplier terms saved." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

/** Customer-specific profile: type, price level, standing discount and terms. */
export async function updateCustomerTermsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const partyId = field(formData, "partyId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!hasBusinessPermission(membership, "sales")) {
      return { error: "You do not have permission to edit customer terms." };
    }

    const customerTypeRaw = optionalField(formData, "customerType");
    const customerType = (["individual", "business", "walk_in", "regular"] as const).includes(
      customerTypeRaw as "individual",
    )
      ? (customerTypeRaw as "individual" | "business" | "walk_in" | "regular")
      : "regular";
    const priceLevelRaw = optionalField(formData, "priceLevel");
    const priceLevel = priceLevelRaw === "wholesale" ? "wholesale" : "retail";
    const discountPercent = numberField(formData, "discountPercent", "Discount", {
      min: 0,
      max: 100,
      fallback: 0,
    });
    const paymentTermsDays = numberField(formData, "paymentTermsDays", "Payment terms", {
      min: 0,
      max: 365,
      fallback: 0,
    });
    const creditLimit = toPaisa(optionalField(formData, "creditLimit"));
    const customerNotes = optionalField(formData, "customerNotes").slice(0, 500);

    const { parties } = await collections();
    const result = await parties.updateOne(
      { _id: partyId, businessId },
      {
        $set: {
          customerType,
          priceLevel,
          discountPercent,
          paymentTermsDays,
          creditLimit,
          customerNotes,
          updatedAt: new Date(),
        },
      },
    );
    if (result.matchedCount === 0) return { error: "Customer not found." };

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "customer.terms_update",
      targetType: "party",
      targetId: partyId,
      meta: { customerType, priceLevel, discountPercent, paymentTermsDays },
    });
    refresh(businessId);
    revalidatePath(`/business/${businessId}/parties/${partyId}`);
    return { ok: true, message: "Customer terms saved." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
