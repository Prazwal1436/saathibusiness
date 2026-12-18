import type { NextRequest } from "next/server";
import { handleOAuthCallback } from "@/server/oauth-callback";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return handleOAuthCallback("google", request, {
    code: params.get("code") ?? "",
    state: params.get("state") ?? "",
    error: params.get("error") ? "Google sign-in was cancelled." : undefined,
  });
}
