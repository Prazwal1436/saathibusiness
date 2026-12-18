import type { NextRequest } from "next/server";
import { handleOAuthCallback } from "@/server/oauth-callback";

// Apple posts the callback back to us (response_mode=form_post) because we
// request the name/email scopes, so both POST and GET are handled.

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const read = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" ? value : "";
  };
  const user = read("user");

  return handleOAuthCallback("apple", request, {
    code: read("code"),
    state: read("state"),
    appleUserJson: user || undefined,
    error: form.get("error") ? "Apple sign-in was cancelled." : undefined,
  });
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return handleOAuthCallback("apple", request, {
    code: params.get("code") ?? "",
    state: params.get("state") ?? "",
    error: params.get("error") ? "Apple sign-in was cancelled." : undefined,
  });
}
