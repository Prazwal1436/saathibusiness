import { NextResponse, type NextRequest } from "next/server";
import { beginOAuth, publicOrigin } from "@/server/oauth";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const origin = publicOrigin(request.url);
  const next = request.nextUrl.searchParams.get("next") ?? undefined;

  try {
    const { url, cookies } = beginOAuth("google", origin, next);
    const response = NextResponse.redirect(url);
    for (const cookie of cookies) {
      response.cookies.set(cookie.name, cookie.value, cookie.options);
    }
    return response;
  } catch (error) {
    const target = new URL(next === "/register" ? "/register" : "/login", origin);
    target.searchParams.set(
      "error",
      error instanceof Error ? error.message : "Google sign-in is unavailable.",
    );
    return NextResponse.redirect(target);
  }
}
