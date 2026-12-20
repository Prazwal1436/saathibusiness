import { collections, newId } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import { isDbConfigured } from "@/lib/env";
import { isOperatingModel, modelLabel } from "@/lib/modules";
import { hashPassword } from "@/lib/password";
import { registerSchema } from "@/lib/validation";
import { ApiError, handle, json, readJson } from "@/server/api";
import { provisionTrialWorkspace } from "@/server/onboarding";
import { limitMessage, requestKey } from "@/server/rate-limit";
import { createSessionToken } from "@/server/session";

/** Self-registration from a native client: account + trial workspace + token. */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    if (!isDbConfigured()) {
      throw new ApiError(503, "Registration is not available yet.");
    }

    const body = await readJson(request);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(
        400,
        parsed.error.issues[0]?.message ?? "Check your details and try again.",
      );
    }
    const input = parsed.data;

    const limited = await limitMessage([
      { key: await requestKey("api-register"), limit: 5, windowSeconds: 600 },
    ]);
    if (limited) throw new ApiError(429, limited);

    const { users } = await collections();
    if (await users.findOne({ email: input.email })) {
      throw new ApiError(409, "An account with this email already exists. Sign in instead.");
    }

    const now = new Date();
    const userId = await newId();
    const passwordHash = await hashPassword(input.password);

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

    const { token, expiresAt } = await createSessionToken(userId);
    return json(
      {
        token,
        expiresAt,
        user: {
          _id: userId,
          name: input.name,
          email: input.email,
          role: "business_admin",
        },
      },
      201,
    );
  });
}
