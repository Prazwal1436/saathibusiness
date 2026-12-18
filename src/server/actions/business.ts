"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { collections, newId } from "@/lib/collections";
import { errorMessage, type ActionState } from "@/lib/actions";
import { withTransaction } from "@/lib/db";
import { slugify } from "@/lib/format";
import { hashPassword } from "@/lib/password";
import {
  addMemberSchema,
  businessProfileSchema,
  createBusinessSchema,
  memberAccessSchema,
  parseForm,
} from "@/lib/validation";
import {
  assertBusinessPermission,
  canManageTeam,
  isOwner,
  requireBusinessAccess,
  requireBusinessUser,
} from "@/server/auth";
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

export async function createBusinessAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const user = await requireBusinessUser();
    const input = parseForm(createBusinessSchema, formData);
    const now = new Date();
    const slug = await uniqueSlug(input.name);

    const businessId = await withTransaction(async (session) => {
      const { businesses, memberships } = await collections();
      const id = await newId();

      await businesses.insertOne(
        {
          _id: id,
          name: input.name,
          slug,
          pan: input.pan,
          address: input.address,
          status: "active",
          createdAt: now,
          updatedAt: now,
        },
        { session },
      );
      await memberships.insertOne(
        {
          _id: await newId(),
          userId: user._id,
          businessId: id,
          role: "owner",
          createdAt: now,
        },
        { session },
      );
      await ensureMainBranch(id, { session, now });
      return id;
    });

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "business.create",
      targetType: "business",
      targetId: businessId,
      meta: { name: input.name },
    });

    revalidatePath("/business");
    redirect(`/business/${businessId}`);
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function updateBusinessAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const input = parseForm(businessProfileSchema, formData);
    const { user, membership } = await requireBusinessAccess(input.businessId);
    assertBusinessPermission(membership, "settings");

    const { businesses } = await collections();
    await businesses.updateOne(
      { _id: input.businessId },
      {
        $set: {
          name: input.name,
          address: input.address,
          pan: input.pan,
          updatedAt: new Date(),
        },
      },
    );

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "business.update",
      targetType: "business",
      targetId: input.businessId,
    });

    revalidatePath(`/business/${input.businessId}`);
    revalidatePath(`/business/${input.businessId}/settings`);
    revalidatePath("/business");
    return { ok: true, message: "Business details saved." };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function setBusinessStatusAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!isOwner(membership.role)) return;

  const { businesses } = await collections();
  const business = await businesses.findOne({ _id: businessId });
  if (!business) return;

  const status = business.status === "active" ? "suspended" : "active";
  await businesses.updateOne(
    { _id: businessId },
    { $set: { status, updatedAt: new Date() } },
  );

  await recordAudit({
    actorUserId: user._id,
    actorRole: user.role,
    action: `business.${status === "active" ? "activate" : "suspend"}`,
    targetType: "business",
    targetId: businessId,
  });

  revalidatePath(`/business/${businessId}`);
  revalidatePath(`/business/${businessId}/settings`);
}

export async function addMemberAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const input = parseForm(addMemberSchema, formData);
    const { user: actor, membership } = await requireBusinessAccess(
      input.businessId,
    );
    assertBusinessPermission(membership, "team");

    const { users, memberships } = await collections();
    let member = await users.findOne({ email: input.email });

    if (!member) {
      if (input.password.length < 8) {
        return {
          error:
            "This person has no account yet. Set an initial password of at least 8 characters.",
        };
      }
      const now = new Date();
      const userId = await newId();
      await users.insertOne({
        _id: userId,
        name: input.name,
        email: input.email,
        passwordHash: await hashPassword(input.password),
        role: "staff",
        status: "active",
        createdAt: now,
        updatedAt: now,
      });
      member = {
        _id: userId,
        name: input.name,
        email: input.email,
        passwordHash: "",
        role: "staff",
        status: "active",
        createdAt: now,
        updatedAt: now,
      };
    }

    const existing = await memberships.findOne({
      userId: member._id,
      businessId: input.businessId,
    });
    if (existing) {
      return { error: "This person is already a member of this business." };
    }

    await memberships.insertOne({
      _id: await newId(),
      userId: member._id,
      businessId: input.businessId,
      role: input.role,
      history: [
        {
          at: new Date(),
          actorUserId: actor._id,
          action: "member_added",
          note: `Invited as ${input.role}`,
          before: "",
          after: input.role,
        },
      ],
      createdAt: new Date(),
    });

    await recordAudit({
      actorUserId: actor._id,
      actorRole: actor.role,
      action: "membership.add",
      targetType: "business",
      targetId: input.businessId,
      meta: { memberId: member._id, role: input.role },
    });

    revalidatePath(`/business/${input.businessId}/team`);
    revalidatePath(`/business/${input.businessId}`);
    return { ok: true, message: `${member.name} added as ${input.role}.` };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function removeMemberAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const membershipId = String(formData.get("membershipId") ?? "");
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!canManageTeam(membership)) return;

  const { memberships } = await collections();
  const target = await memberships.findOne({
    _id: membershipId,
    businessId,
  });
  if (!target) return;
  if (target.role === "owner") return;

  await memberships.deleteOne({ _id: membershipId, businessId });

  await recordAudit({
    businessId,
    actorUserId: user._id,
    actorRole: user.role,
    action: "membership.remove",
    targetType: "business",
    targetId: businessId,
    meta: { memberId: target.userId },
  });

  revalidatePath(`/business/${businessId}/team`);
  revalidatePath(`/business/${businessId}`);
}

export async function changeMemberRoleAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const membershipId = String(formData.get("membershipId") ?? "");
  const nextRole = String(formData.get("role") ?? "");
  const allowed = ["admin", "staff", "accountant"] as const;

  const { user, membership } = await requireBusinessAccess(businessId);
  if (!canManageTeam(membership)) return;
  if (!(allowed as readonly string[]).includes(nextRole)) return;

  const { memberships } = await collections();
  const target = await memberships.findOne({ _id: membershipId, businessId });
  if (!target || target.role === "owner") return;

  await memberships.updateOne(
    { _id: membershipId, businessId },
    {
      $set: { role: nextRole as (typeof allowed)[number] },
      $push: {
        history: {
          at: new Date(),
          actorUserId: user._id,
          action: "role_changed",
          note: "Role updated",
          before: target.role,
          after: nextRole,
        },
      },
    },
  );

  await recordAudit({
    actorUserId: user._id,
    actorRole: user.role,
    action: "membership.change_role",
    targetType: "business",
    targetId: businessId,
    meta: { memberId: target.userId, role: nextRole },
  });

  revalidatePath(`/business/${businessId}/team`);
}

/**
 * Owners/admins with the "team" permission set a member's capability list and
 * branch scope. An empty branch selection means every branch of this business.
 */
export async function updateMemberAccessAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const input = parseForm(memberAccessSchema, formData);
    const { user, membership } = await requireBusinessAccess(input.businessId);
    assertBusinessPermission(membership, "team");

    const { branches, memberships } = await collections();
    const target = await memberships.findOne({
      _id: input.membershipId,
      businessId: input.businessId,
    });
    if (!target) return { error: "Member not found in this business." };
    if (target.role === "owner") {
      return { error: "The owner's access cannot be edited here." };
    }

    let branchIds: string[] = [];
    if (!input.allBranches && input.branchIds.length > 0) {
      const allowed = await branches
        .find({
          businessId: input.businessId,
          _id: { $in: input.branchIds },
        })
        .project({ _id: 1 })
        .toArray();
      branchIds = allowed.map((branch) => branch._id);
    }

    await memberships.updateOne(
      { _id: target._id, businessId: input.businessId },
      {
        $set: { permissions: input.permissions, branchIds },
        $push: {
          history: {
            at: new Date(),
            actorUserId: user._id,
            action: "access_updated",
            note: "Capabilities or branch scope changed",
            before: `${target.permissions?.join(", ") ?? "role defaults"} / ${target.branchIds?.join(", ") || "all branches"}`,
            after: `${input.permissions.join(", ") || "none"} / ${branchIds.join(", ") || "all branches"}`,
          },
        },
      },
    );

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "membership.update_access",
      targetType: "business",
      targetId: input.businessId,
      meta: {
        memberId: target.userId,
        permissions: input.permissions,
        branchIds,
      },
    });

    revalidatePath(`/business/${input.businessId}/team`);
    return { ok: true, message: "Member access saved." };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

function isRedirectError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}
