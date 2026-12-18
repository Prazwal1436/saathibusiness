import "server-only";

import { collections } from "@/lib/collections";
import type { PartyDoc, UserRole } from "@/lib/types";
import { recordAudit } from "@/server/audit";

export async function getCustomerIdentity(id: string) {
  const { customerIdentities } = await collections();
  return customerIdentities.findOne({ _id: id.trim().toUpperCase() });
}

export interface LinkCustomerIdentityInput {
  businessId: string;
  partyId: string;
  identityId: string;
  applyBilling: boolean;
  userId: string;
  userRole: UserRole;
}

/**
 * Links an optional Saathi Customer ID to a customer record. Only billing
 * fields are read, and PAN is copied only when the customer shared it. Nothing
 * from the wider Saathi app (personal history, health, etc.) is touched.
 */
export async function linkCustomerIdentity(
  input: LinkCustomerIdentityInput,
): Promise<{ identityId: string; displayName: string }> {
  const { customerIdentities, parties } = await collections();
  const identityId = input.identityId.trim().toUpperCase();

  const identity = await customerIdentities.findOne({ _id: identityId });
  if (!identity) throw new Error("That Saathi Customer ID was not found.");
  if (!identity.shareBilling) {
    throw new Error("This customer has not shared their billing details.");
  }

  const party = await parties.findOne({
    _id: input.partyId,
    businessId: input.businessId,
  });
  if (!party) throw new Error("Customer not found in this business.");
  if (!party.roles.includes("customer")) {
    throw new Error("Only customer records can link a Saathi Customer ID.");
  }

  const updates: Partial<PartyDoc> = {
    saathiCustomerId: identity._id,
    updatedAt: new Date(),
  };
  if (input.applyBilling) {
    if (identity.address) updates.address = identity.address;
    if (identity.phone) updates.phone = identity.phone;
    if (identity.email) updates.email = identity.email;
    if (identity.sharePan && identity.pan) updates.pan = identity.pan;
  }

  await parties.updateOne(
    { _id: party._id, businessId: input.businessId },
    { $set: updates },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "customer_id.link",
    targetType: "party",
    targetId: party._id,
    meta: { identityId: identity._id, applyBilling: input.applyBilling },
  });

  return { identityId: identity._id, displayName: identity.displayName };
}

export async function unlinkCustomerIdentity(input: {
  businessId: string;
  partyId: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { parties } = await collections();
  await parties.updateOne(
    { _id: input.partyId, businessId: input.businessId },
    { $unset: { saathiCustomerId: "" }, $set: { updatedAt: new Date() } },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "customer_id.unlink",
    targetType: "party",
    targetId: input.partyId,
  });
}
