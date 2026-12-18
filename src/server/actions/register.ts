"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { collections, newId } from "@/lib/collections";
import { errorMessage, type ActionState } from "@/lib/actions";
import { withTransaction } from "@/lib/db";
import { isDbConfigured } from "@/lib/env";
import { isOperatingModel, modelLabel } from "@/lib/modules";
import { hashPassword } from "@/lib/password";
import { parseForm, registerSchema } from "@/lib/validation";
import { recordAudit } from "@/server/audit";
import { provisionTrialWorkspace } from "@/server/onboarding";
import { limitMessage, requestKey } from "@/server/rate-limit";
import { createSession, getSessionUser } from "@/server/session";

function isRedirectError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}

/**
 * Public self-registration: creates the user's login account and provisions
 * their own isolated business workspace right away, starting a 7-day trial.
 * No master-admin approval is needed; the request record is stored as
 * already approved for the admin's records.
 */
export async function registerAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    if (!isDbConfigured()) {
      return {
        error:
          "Registration is not available yet because the database is not configured. Please contact the Saathi team.",
      };
    }

    const existingSession = await getSessionUser();
    if (existingSession) {
      redirect(existingSession.role === "master_admin" ? "/master-admin" : "/business");
    }

    const input = parseForm(registerSchema, formData);

    const limited = await limitMessage([
      { key: await requestKey("register"), limit: 5, windowSeconds: 600 },
    ]);
    if (limited) return { error: limited };

    const { users } = await collections();

    if (await users.findOne({ email: input.email })) {
      return {
        error: "An account with this email already exists. Sign in instead.",
      };
    }

    const now = new Date();
    const userId = await newId();
    const passwordHash = await hashPassword(input.password);

    // The account, its trial workspace, main branch, subscription and request
    // record commit together or not at all.
    await withTransaction(async (session) => {
      await users.insertOne(
        {
          _id: userId,
          name: input.name,
          email: input.email,
          passwordHash,
          role: "business_admin",
          status: "active",
          provider: "password",
          createdAt: now,
          updatedAt: now,
        },
        { session },
      );

      await provisionTrialWorkspace(
        {
          userId,
          contactName: input.name,
          email: input.email,
          businessName: input.businessName,
          phone: input.phone,
          address: input.address,
          pan: input.pan,
          businessType:
            input.businessType ||
            (isOperatingModel(input.operatingModel)
              ? modelLabel(input.operatingModel)
              : ""),
          operatingModel: isOperatingModel(input.operatingModel)
            ? input.operatingModel
            : undefined,
          existingBusiness: input.existingBusiness,
          message: input.message,
          planId: input.planId || null,
        },
        { session },
      );
    });

    await recordAudit({
      actorUserId: userId,
      actorRole: "business_admin",
      action: "user.register",
      targetType: "user",
      targetId: userId,
      meta: { email: input.email, businessName: input.businessName },
    });

    await createSession(userId);
    revalidatePath("/business");
    redirect("/business");
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { error: errorMessage(error) };
  }
}
