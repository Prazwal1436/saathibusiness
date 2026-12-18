"use server";

import { revalidatePath } from "next/cache";
import { collections, newId } from "@/lib/collections";
import { errorMessage, type ActionState } from "@/lib/actions";
import { canAccessBranch } from "@/lib/permissions";
import { branchSchema, parseForm } from "@/lib/validation";
import {
  assertBusinessPermission,
  hasBusinessPermission,
  requireBusinessAccess,
} from "@/server/auth";
import { recordAudit } from "@/server/audit";
import { uniqueBranchCode } from "@/server/branches";

/**
 * Creates or renames a branch. Branch operations are business-scoped and
 * guarded by the "settings" permission plus the plan's branch limit.
 */
export async function saveBranchAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const input = parseForm(branchSchema, formData);
    const { user, membership } = await requireBusinessAccess(input.businessId);
    assertBusinessPermission(membership, "settings");

    const { branches, plans, subscriptions } = await collections();
    const now = new Date();

    if (input.branchId) {
      const existing = await branches.findOne({
        _id: input.branchId,
        businessId: input.businessId,
      });
      if (!existing) return { error: "Branch not found in this business." };
      if (!canAccessBranch(membership, existing._id)) {
        return { error: "You do not have access to that branch." };
      }

      const code = input.code || existing.code;
      if (
        code !== existing.code &&
        (await branches.findOne({
          businessId: input.businessId,
          code,
          _id: { $ne: existing._id },
        }))
      ) {
        return { error: "Another branch already uses that code." };
      }

      await branches.updateOne(
        { _id: existing._id, businessId: input.businessId },
        {
          $set: {
            name: input.name,
            code,
            kind: input.kind,
            address: input.address,
            phone: input.phone,
            updatedAt: now,
          },
        },
      );

      await recordAudit({
        actorUserId: user._id,
        actorRole: user.role,
        action: "branch.update",
        targetType: "branch",
        targetId: existing._id,
        meta: { businessId: input.businessId, code },
      });

      revalidatePath(`/business/${input.businessId}/settings`);
      return { ok: true, message: `Branch “${input.name}” saved.` };
    }

    const subscription = await subscriptions.findOne({
      businessId: input.businessId,
    });
    const plan = subscription
      ? await plans.findOne({ _id: subscription.planId })
      : null;
    if (plan) {
      const count = await branches.countDocuments({
        businessId: input.businessId,
        status: "active",
      });
      if (count >= plan.maxBranches) {
        return {
          error: `Your plan allows ${plan.maxBranches} active branch${plan.maxBranches === 1 ? "" : "es"}. Upgrade to add another.`,
        };
      }
    }

    const code =
      input.code || (await uniqueBranchCode(input.businessId, input.name));
    if (await branches.findOne({ businessId: input.businessId, code })) {
      return { error: "Another branch already uses that code." };
    }

    const branchId = await newId();
    await branches.insertOne({
      _id: branchId,
      businessId: input.businessId,
      name: input.name,
      code,
      kind: input.kind,
      address: input.address,
      phone: input.phone,
      isMain: false,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "branch.create",
      targetType: "branch",
      targetId: branchId,
      meta: { businessId: input.businessId, code },
    });

    revalidatePath(`/business/${input.businessId}/settings`);
    return { ok: true, message: `Branch “${input.name}” created.` };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function toggleBranchStatusAction(
  formData: FormData,
): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const branchId = String(formData.get("branchId") ?? "");

  const { user, membership } = await requireBusinessAccess(businessId);
  if (!hasBusinessPermission(membership, "settings")) return;

  const { branches } = await collections();
  const branch = await branches.findOne({ _id: branchId, businessId });
  if (!branch || branch.isMain) return;
  if (!canAccessBranch(membership, branch._id)) return;

  const status = branch.status === "active" ? "inactive" : "active";
  await branches.updateOne(
    { _id: branch._id, businessId },
    { $set: { status, updatedAt: new Date() } },
  );

  await recordAudit({
    actorUserId: user._id,
    actorRole: user.role,
    action: `branch.${status === "active" ? "activate" : "deactivate"}`,
    targetType: "branch",
    targetId: branch._id,
    meta: { businessId },
  });

  revalidatePath(`/business/${businessId}/settings`);
}
