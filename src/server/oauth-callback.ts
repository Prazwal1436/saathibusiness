import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import {
  clearOAuthCookies,
  completeOAuth,
  OAUTH_COOKIE_NAMES,
  publicOrigin,
  type OAuthProvider,
} from "@/server/oauth";
import { finishOAuthSignIn } from "@/server/oauth-account";

export interface OAuthCallbackParams {
  code: string;
  state: string;
  appleUserJson?: string;
  error?: string;
}

export async function handleOAuthCallback(
  provider: OAuthProvider,
  request: NextRequest,
  params: OAuthCallbackParams,
): Promise<NextResponse> {
  const origin = publicOrigin(request.url);
  const next = request.cookies.get(OAUTH_COOKIE_NAMES.next)?.value;

  try {
    if (params.error) throw new Error(params.error);
    const result = await completeOAuth(provider, {
      origin,
      ...params,
      cookies: {
        state: request.cookies.get(OAUTH_COOKIE_NAMES.state)?.value,
        verifier: request.cookies.get(OAUTH_COOKIE_NAMES.verifier)?.value,
        next,
      },
    });

    const response = await finishOAuthSignIn(result.profile, origin, result.next);
    clearCookies(response, provider);
    return response;
  } catch (error) {
    const url = new URL(next === "/register" ? "/register" : "/login", origin);
    url.searchParams.set(
      "error",
      error instanceof Error ? error.message : "Sign-in failed. Please try again.",
    );
    const response = NextResponse.redirect(url);
    clearCookies(response, provider);
    return response;
  }
}

function clearCookies(response: NextResponse, provider: OAuthProvider): void {
  for (const cookie of clearOAuthCookies(provider)) {
    response.cookies.set(cookie.name, cookie.value, cookie.options);
  }
}
