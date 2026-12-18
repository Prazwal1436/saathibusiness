"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { collections } from "@/lib/collections";
import {
  errorMessage,
  isNextControlFlow,
  type ActionState,
} from "@/lib/actions";
import { businessSetupSchema, parseForm } from "@/lib/validation";
import {
  assertBusinessPermission,
  requireBusinessAccess,
} from "@/server/auth";
import { recordAudit } from "@/server/audit";

/**
 * Saves the business profile, operating model, activated modules and
 * preferences. Existing businesses are sent to inventory to enter opening
 * stock; new businesses land on the overview with an empty workspace.
 */
export async function completeSetupAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let destination: string;

  try {
    const input = parseForm(businessSetupSchema, formData);
    const { user, membership } = await requireBusinessAccess(input.businessId);
    assertBusinessPermission(membership, "settings");

    const { businesses } = await collections();
    const now = new Date();

    await businesses.updateOne(
      { _id: input.businessId },
      {
        $set: {
          legalName: input.legalName,
          phone: input.phone,
          email: input.email,
          address: input.address,
          panVatStatus: input.panVatStatus,
          vatNumber: input.vatNumber,
          registrationAuthority: input.registrationAuthority,
          registrationNumber: input.registrationNumber,
          category: input.operatingModel,
          modules: input.modules,
          fiscalYearStartMonth: input.fiscalYearStartMonth,
          invoicePrefix: input.invoicePrefix,
          invoiceFooter: input.invoiceFooter,
          onboarding: {
            existingBusiness: input.existingBusiness,
            completedAt: now,
          },
          updatedAt: now,
        },
      },
    );

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "business.setup",
      targetType: "business",
      targetId: input.businessId,
      meta: {
        operatingModel: input.operatingModel,
        modules: input.modules,
        existingBusiness: input.existingBusiness,
      },
    });

    revalidatePath(`/business/${input.businessId}`);
    revalidatePath(`/business/${input.businessId}/settings`);

    destination = input.existingBusiness
      ? `/business/${input.businessId}/opening-stock`
      : `/business/${input.businessId}`;
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }

  redirect(destination);
}
