import { json } from "@/server/api";

/** Describes the native-client API surface served by this deployment. */
export async function GET(): Promise<Response> {
  return json({
    name: "Saathi Business API",
    version: "v1",
    auth: "Bearer token from POST /api/v1/auth/login",
    resources: [
      "auth",
      "businesses",
      "dashboard",
      "products",
      "parties",
      "sales",
      "purchases",
      "payments",
      "expenses",
      "reports",
      "notifications",
      "meta",
    ],
  });
}
