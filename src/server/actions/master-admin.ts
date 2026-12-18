"use server";

import { revalidatePath } from "next/cache";
import { collections, newId } from "@/lib/collections";
import {
  errorMessage,
  field,
  isEmail,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { slugify } from "@/lib/format";
import { hashPassword } from "@/lib/password";
import { requireMasterAdmin } from "@/server/auth";
import { recordAudit } from "@/server/audit";
import { ensureMainBranch } from "@/server/branches";

async function uniqueSlug(base: string): Promise<string> {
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

export async function createBusinessAdminAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await requireMasterAdmin();

    const name = field(formData, "name", { min: 2, max: 80 });
    const email = field(formData, "email", { min: 3, max: 120 }).toLowerCase();
    const password = String(formData.get("password") ?? "");
    const businessName = optionalField(formData, "businessName");
    const planId = optionalField(formData, "planId");

    if (!isEmail(email)) return { error: "Enter a valid email address." };
    if (password.length < 8) {
      return { error: "Password must be at least 8 characters." };
    }

    const { users, businesses, memberships, subscriptions, plans } =
      await collections();

    if (await users.findOne({ email })) {
      return { error: "A user with this email already exists." };
    }

    let plan = null;
    if (planId) {
      plan = await plans.findOne({ _id: planId });
      if (!plan) return { error: "Selected plan no longer exists." };
    }

    const now = new Date();
    const userId = await newId();
    await users.insertOne({
      _id: userId,
      name,
      email,
      passwordHash: await hashPassword(password),
      role: "business_admin",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    let businessId: string | null = null;
    if (businessName) {
      businessId = await newId();
      await businesses.insertOne({
        _id: businessId,
        name: businessName,
        slug: await uniqueSlug(businessName),
        pan: "",
        address: "",
        status: "active",
        createdAt: now,
        updatedAt: now,
      });
      await memberships.insertOne({
        _id: await newId(),
        userId,
        businessId,
        role: "owner",
        createdAt: now,
      });
      await ensureMainBranch(businessId, { now });
      if (plan) {
        await subscriptions.insertOne({
          _id: await newId(),
          businessId,
          planId: plan._id,
          status: "trialing",
          seats: plan.maxUsers,
          startedAt: now,
          renewsAt: null,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    await recordAudit({
      actorUserId: actor._id,
      actorRole: actor.role,
      action: "user.create_business_admin",
      targetType: "user",
      targetId: userId,
      meta: { email, businessId },
    });

    revalidatePath("/master-admin/users");
    revalidatePath("/master-admin/businesses");
    revalidatePath("/master-admin");

    return {
      ok: true,
      message: businessId
        ? `Created ${name} and the business “${businessName}”.`
        : `Created ${name}. They can create a business from /business.`,
    };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function savePlanAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await requireMasterAdmin();

    const planId = optionalField(formData, "planId");
    const name = field(formData, "name", { min: 2, max: 60 });
    const code = slugify(field(formData, "code", { min: 2, max: 40 })).toUpperCase();
    const description = optionalField(formData, "description").slice(0, 300);
    const priceNpr = Number(formData.get("priceNpr") ?? 0);
    const interval = formData.get("interval") === "yearly" ? "yearly" : "monthly";
    const maxUsers = Number(formData.get("maxUsers") ?? 5);
    const maxBranches = Number(formData.get("maxBranches") ?? 1);
    const features = optionalField(formData, "features")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 20);

    if (!code) return { error: "Enter a valid plan code." };
    if (!Number.isFinite(priceNpr) || priceNpr < 0) {
      return { error: "Price must be zero or more." };
    }
    if (!Number.isInteger(maxUsers) || maxUsers < 1 || maxUsers > 10_000) {
      return { error: "User limit must be a whole number of 1 or more." };
    }
    if (!Number.isInteger(maxBranches) || maxBranches < 1 || maxBranches > 10_000) {
      return { error: "Branch limit must be a whole number of 1 or more." };
    }

    const { plans } = await collections();
    const now = new Date();

    if (planId) {
      const existing = await plans.findOne({ _id: planId });
      if (!existing) return { error: "Plan not found." };

      const duplicate = await plans.findOne({ code, _id: { $ne: planId } });
      if (duplicate) return { error: "Another plan already uses that code." };

      await plans.updateOne(
        { _id: planId },
        {
          $set: {
            name,
            code,
            description,
            priceNpr,
            interval,
            maxUsers,
            maxBranches,
            features,
            updatedAt: now,
          },
        },
      );

      await recordAudit({
        actorUserId: actor._id,
        actorRole: actor.role,
        action: "plan.update",
        targetType: "plan",
        targetId: planId,
        meta: { code },
      });

      revalidatePath("/master-admin/plans");
      revalidatePath(`/master-admin/plans/${planId}`);
      return { ok: true, message: "Plan updated." };
    }

    if (await plans.findOne({ code })) {
      return { error: "Another plan already uses that code." };
    }

    const id = await newId();
    await plans.insertOne({
      _id: id,
      name,
      code,
      description,
      priceNpr,
      interval,
      maxUsers,
      maxBranches,
      features,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    await recordAudit({
      actorUserId: actor._id,
      actorRole: actor.role,
      action: "plan.create",
      targetType: "plan",
      targetId: id,
      meta: { code },
    });

    revalidatePath("/master-admin/plans");
    revalidatePath("/master-admin");
    return { ok: true, message: `Plan “${name}” created.` };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function togglePlanStatusAction(formData: FormData): Promise<void> {
  const actor = await requireMasterAdmin();
  const planId = String(formData.get("planId") ?? "");
  const { plans } = await collections();
  const plan = await plans.findOne({ _id: planId });
  if (!plan) return;

  const status = plan.status === "active" ? "archived" : "active";
  await plans.updateOne(
    { _id: planId },
    { $set: { status, updatedAt: new Date() } },
  );

  await recordAudit({
    actorUserId: actor._id,
    actorRole: actor.role,
    action: `plan.${status === "active" ? "activate" : "archive"}`,
    targetType: "plan",
    targetId: planId,
  });

  revalidatePath("/master-admin/plans");
  revalidatePath(`/master-admin/plans/${planId}`);
}

export async function assignSubscriptionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await requireMasterAdmin();
    const businessId = field(formData, "businessId");
    const planId = optionalField(formData, "planId");
    const statusValue = optionalField(formData, "status");
    const renewsAtRaw = optionalField(formData, "renewsAt");

    const allowedStatus = ["trialing", "active", "past_due", "cancelled"] as const;
    const status = (allowedStatus as readonly string[]).includes(statusValue)
      ? (statusValue as (typeof allowedStatus)[number])
      : "trialing";

    const { businesses, plans, subscriptions } = await collections();
    const business = await businesses.findOne({ _id: businessId });
    if (!business) return { error: "Business not found." };

    if (!planId) {
      await subscriptions.deleteOne({ businessId });
      revalidatePath(`/master-admin/businesses/${businessId}`);
      return { ok: true, message: "Subscription removed." };
    }

    const plan = await plans.findOne({ _id: planId });
    if (!plan) return { error: "Plan not found." };

    const renewsAt = renewsAtRaw ? new Date(`${renewsAtRaw}T00:00:00.000Z`) : null;
    if (renewsAt && Number.isNaN(renewsAt.getTime())) {
      return { error: "Enter a valid renewal date." };
    }

    const now = new Date();
    await subscriptions.updateOne(
      { businessId },
      {
        $set: {
          planId,
          status,
          seats: plan.maxUsers,
          renewsAt,
          updatedAt: now,
        },
        $setOnInsert: {
          _id: await newId(),
          businessId,
          startedAt: now,
          createdAt: now,
        },
      },
      { upsert: true },
    );

    await recordAudit({
      actorUserId: actor._id,
      actorRole: actor.role,
      action: "subscription.assign",
      targetType: "business",
      targetId: businessId,
      meta: { planId, status },
    });

    revalidatePath(`/master-admin/businesses/${businessId}`);
    revalidatePath("/master-admin/businesses");
    revalidatePath("/master-admin");
    return { ok: true, message: "Subscription saved." };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function toggleUserStatusAction(formData: FormData): Promise<void> {
  const actor = await requireMasterAdmin();
  const userId = String(formData.get("userId") ?? "");
  if (userId === actor._id) return;

  const { users } = await collections();
  const user = await users.findOne({ _id: userId });
  if (!user) return;

  const status = user.status === "active" ? "disabled" : "active";
  await users.updateOne(
    { _id: userId },
    { $set: { status, updatedAt: new Date() } },
  );
  if (status === "disabled") {
    const { sessions } = await collections();
    await sessions.deleteMany({ userId });
  }

  await recordAudit({
    actorUserId: actor._id,
    actorRole: actor.role,
    action: `user.${status === "active" ? "enable" : "disable"}`,
    targetType: "user",
    targetId: userId,
  });

  revalidatePath("/master-admin/users");
}

/**
 * Approves a public business request: creates the isolated business tenant,
 * makes the requesting user its owner, and assigns the chosen plan
 * (trialing unless set to active). Existing approved requests are a no-op.
 */
export async function approveBusinessRequestAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await requireMasterAdmin();
    const requestId = field(formData, "requestId");
    const planId = optionalField(formData, "planId");
    const statusValue = optionalField(formData, "status");
    const allowedStatus = ["trialing", "active"] as const;
    const subscriptionStatus = (allowedStatus as readonly string[]).includes(statusValue)
      ? (statusValue as (typeof allowedStatus)[number])
      : "trialing";

    const { businessRequests, businesses, memberships, subscriptions, plans, users } =
      await collections();
    const request = await businessRequests.findOne({ _id: requestId });
    if (!request) return { error: "Request not found." };
    if (request.status !== "pending") {
      return {
        error:
          request.status === "approved"
            ? "This request was already approved."
            : "This request was already rejected.",
      };
    }

    const owner = await users.findOne({ _id: request.userId });
    if (!owner) return { error: "The requesting account no longer exists." };

    let plan = null;
    if (planId) {
      plan = await plans.findOne({ _id: planId });
      if (!plan) return { error: "Selected plan no longer exists." };
    }

    const now = new Date();
    const businessId = await newId();
    await businesses.insertOne({
      _id: businessId,
      name: request.businessName,
      slug: await uniqueSlug(request.businessName),
      pan: request.pan,
      address: request.address,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    await memberships.insertOne({
      _id: await newId(),
      userId: request.userId,
      businessId,
      role: "owner",
      createdAt: now,
    });
    await ensureMainBranch(businessId, { now });
    if (plan) {
      await subscriptions.insertOne({
        _id: await newId(),
        businessId,
        planId: plan._id,
        status: subscriptionStatus,
        seats: plan.maxUsers,
        startedAt: now,
        renewsAt: null,
        createdAt: now,
        updatedAt: now,
      });
    }

    await businessRequests.updateOne(
      { _id: requestId },
      {
        $set: {
          status: "approved",
          createdBusinessId: businessId,
          reviewedBy: actor._id,
          reviewedAt: now,
          reviewReason: null,
          updatedAt: now,
        },
      },
    );

    await recordAudit({
      actorUserId: actor._id,
      actorRole: actor.role,
      action: "business_request.approve",
      targetType: "business",
      targetId: businessId,
      meta: { requestId, planId: plan?._id ?? null, subscriptionStatus },
    });

    revalidatePath("/master-admin/requests");
    revalidatePath("/master-admin/businesses");
    revalidatePath("/master-admin");
    revalidatePath("/business");
    return {
      ok: true,
      message: `Approved “${request.businessName}”. The owner can now sign in and open it.`,
    };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function rejectBusinessRequestAction(formData: FormData): Promise<void> {
  const actor = await requireMasterAdmin();
  const requestId = String(formData.get("requestId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);

  const { businessRequests } = await collections();
  const request = await businessRequests.findOne({ _id: requestId });
  if (!request || request.status !== "pending") return;

  const now = new Date();
  await businessRequests.updateOne(
    { _id: requestId },
    {
      $set: {
        status: "rejected",
        reviewReason: reason || null,
        reviewedBy: actor._id,
        reviewedAt: now,
        updatedAt: now,
      },
    },
  );

  await recordAudit({
    actorUserId: actor._id,
    actorRole: actor.role,
    action: "business_request.reject",
    targetType: "business_request",
    targetId: requestId,
    meta: { reason: reason || null },
  });

  revalidatePath("/master-admin/requests");
  revalidatePath("/master-admin");
  revalidatePath("/business");
}
