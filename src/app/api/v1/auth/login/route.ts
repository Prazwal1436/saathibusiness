import { collections } from "@/lib/collections";
import { isDbConfigured } from "@/lib/env";
import { verifyPassword } from "@/lib/password";
import { loginSchema } from "@/lib/validation";
import { ApiError, handle, json, readJson } from "@/server/api";
import { ensureBootstrap } from "@/server/bootstrap";
import { limitMessage, requestKey } from "@/server/rate-limit";
import { createSessionToken } from "@/server/session";

/** Signs a native client in and returns a bearer token for later requests. */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    if (!isDbConfigured()) {
      throw new ApiError(503, "The database is not configured yet.");
    }

    const body = await readJson(request);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(
        400,
        parsed.error.issues[0]?.message ?? "Check your details and try again.",
      );
    }

    const { email, password } = parsed.data;
    const limited = await limitMessage([
      { key: await requestKey("api-login-ip"), limit: 20, windowSeconds: 300 },
      { key: `api-login-email:${email}`, limit: 10, windowSeconds: 300 },
    ]);
    if (limited) throw new ApiError(429, limited);

    await ensureBootstrap();
    const { users } = await collections();
    const user = await users.findOne({ email });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw new ApiError(401, "Invalid email or password.");
    }
    if (user.status !== "active") {
      throw new ApiError(
        403,
        "This account has been disabled. Contact your administrator.",
      );
    }

    const { token, expiresAt } = await createSessionToken(user._id);
    return json({
      token,
      expiresAt,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  });
}
