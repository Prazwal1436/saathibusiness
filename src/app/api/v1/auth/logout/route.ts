import { handle, json } from "@/server/api";
import { destroySession, destroySessionToken } from "@/server/session";

/** Revokes the current session (bearer token or web cookie). */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    const authorization = request.headers.get("authorization") ?? "";
    if (authorization.toLowerCase().startsWith("bearer ")) {
      const token = authorization.slice(7).trim();
      if (token) await destroySessionToken(token);
    } else {
      await destroySession();
    }
    return json({ ok: true });
  });
}
