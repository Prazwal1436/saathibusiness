import "server-only";

import type { ClientSession } from "mongodb";
import { collections, newId } from "@/lib/collections";
import { slugify } from "@/lib/format";
import { recommendedModules } from "@/lib/modules";
import { trialWindow } from "@/lib/trial";
import type { OperatingModel } from "@/lib/types";
import { recordAudit } from "@/server/audit";
import { ensureMainBranch } from "@/server/branches";

export async function uniqueBusinessSlug(base: string): Promise<string> {
  const { businesses } = await collections();
  const root = slugify(base) || "business";
  let candidate = root;
  let counter = 2;
  while (await businesses.findOne({ slug: candidate })) {
    candidate = `${root}-${counter}`;
    counter += 1;
  }
  return candidate;
}

export interface ProvisionTrialInput {
  userId: string;
  contactName: string;
  email: string;
  businessName: string;
  phone?: string;
  businessType?: string;
  operatingModel?: OperatingModel;
  existingBusiness?: boolean;
  pan?: string;
  address?: string;
  planId?: string | null;
  message?: string;
}

/**
 * Creates a business tenant for a brand-new account and starts its 7-day
 * trial immediately, with no admin approval in the loop. The registration
 * request is stored as already approved so the master admin still has a
 * record of every sign-up.
 *
 * If the requested plan is missing, the cheapest active plan is used. When
 * no plan exists at all the workspace is still created, just without a
 * subscription until an admin assigns one.
 */
export async function provisionTrialWorkspace(
  input: ProvisionTrialInput,
  options: { session?: ClientSession } = {},
): Promise<{ businessId: string; planId: string | null; trialEndsAt: Date | null }> {
  const { session } = options;
  const { businesses, memberships, subscriptions, plans, businessRequests } =
    await collections();

  const now = new Date();
  const { trialEndsAt } = trialWindow(now);

  let plan = null;
  if (input.planId) {
    plan = await plans.findOne({ _id: input.planId, status: "active" });
  }
  if (!plan) {
    plan = await plans.findOne({ status: "active" }, { sort: { priceNpr: 1 } });
  }

  const businessId = await newId();
  await businesses.insertOne(
    {
      _id: businessId,
      name: input.businessName,
      slug: await uniqueBusinessSlug(input.businessName),
      pan: input.pan ?? "",
      address: input.address ?? "",
      phone: input.phone ?? "",
      email: input.email,
      category: input.operatingModel,
      modules: input.operatingModel
        ? recommendedModules(input.operatingModel)
        : undefined,
      onboarding: {
        existingBusiness: input.existingBusiness ?? false,
        completedAt: null,
      },
      status: "active",
      createdAt: now,
      updatedAt: now,
    },
    { session },
  );

  await ensureMainBranch(businessId, { session, now });

  await memberships.insertOne(
    {
      _id: await newId(),
      userId: input.userId,
      businessId,
      role: "owner",
      createdAt: now,
    },
    { session },
  );

  if (plan) {
    await subscriptions.insertOne(
      {
        _id: await newId(),
        businessId,
        planId: plan._id,
        status: "trialing",
        seats: plan.maxUsers,
        startedAt: now,
        renewsAt: trialEndsAt,
        trialEndsAt,
        createdAt: now,
        updatedAt: now,
      },
      { session },
    );
  }

  await businessRequests.insertOne(
    {
      _id: await newId(),
      userId: input.userId,
      contactName: input.contactName,
      email: input.email,
      phone: input.phone ?? "",
      businessName: input.businessName,
      businessType: input.businessType ?? "",
      pan: input.pan ?? "",
      address: input.address ?? "",
      planId: plan?._id ?? null,
      message: input.message ?? "",
      // Self-serve: approved at creation, no review step.
      status: "approved",
      createdBusinessId: businessId,
      reviewReason: null,
      reviewedBy: null,
      reviewedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    { session },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: "business_admin",
    action: "business_request.auto_approve",
    targetType: "business",
    targetId: businessId,
    meta: {
      email: input.email,
      businessName: input.businessName,
      planId: plan?._id ?? null,
      trialEndsAt,
    },
    session,
  });

  return {
    businessId,
    planId: plan?._id ?? null,
    trialEndsAt: plan ? trialEndsAt : null,
  };
}
