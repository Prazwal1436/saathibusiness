import { collections } from "@/lib/collections";
import {
  ApiError,
  handle,
  json,
  pagination,
  readJson,
  requireApiBusiness,
  str,
} from "@/server/api";

/** In-app notifications for this business, unread first. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    await requireApiBusiness(businessId);
    const { limit, offset } = pagination(new URL(request.url));
    const { notifications } = await collections();
    const filter = { businessId, status: { $ne: "dismissed" as const } };
    const [items, total, unread] = await Promise.all([
      notifications
        .find(filter)
        .sort({ status: 1, createdAt: -1 })
        .skip(offset)
        .limit(limit)
        .toArray(),
      notifications.countDocuments(filter),
      notifications.countDocuments({ businessId, status: "unread" }),
    ]);
    return json({ items, total, unread, limit, offset });
  });
}

/** Marks one notification read, or dismisses it. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    await requireApiBusiness(businessId);
    const body = await readJson(request);
    const id = str(body, "id");
    if (!id) throw new ApiError(400, "Which notification?");
    const action = str(body, "action") === "dismiss" ? "dismissed" : "read";
    const { notifications } = await collections();
    const result = await notifications.updateOne(
      { _id: id, businessId },
      { $set: { status: action } },
    );
    if (result.matchedCount === 0) throw new ApiError(404, "Notification not found.");
    return json({ _id: id, status: action });
  });
}
