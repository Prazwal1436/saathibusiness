import { handle, json, mePayload, requireApiUser } from "@/server/api";

/** Current user plus every business they can open. */
export async function GET(): Promise<Response> {
  return handle(async () => {
    const user = await requireApiUser();
    return json(await mePayload(user));
  });
}
