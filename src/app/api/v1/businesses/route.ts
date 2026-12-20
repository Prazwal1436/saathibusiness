import { handle, json, mePayload, requireApiUser } from "@/server/api";

/** Every business the signed-in user belongs to. */
export async function GET(): Promise<Response> {
  return handle(async () => {
    const user = await requireApiUser();
    const payload = await mePayload(user);
    return json(payload.businesses);
  });
}
