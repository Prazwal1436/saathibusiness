import { handle, json, requireApiBusiness } from "@/server/api";
import { getDashboard } from "@/server/operations";
import { getBusinessSubscription } from "@/server/tenancy";

/** Everything the mobile home screen shows for one business. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    const { business, membership } = await requireApiBusiness(businessId);
    const [dashboard, subscription] = await Promise.all([
      getDashboard(businessId),
      getBusinessSubscription(businessId),
    ]);
    return json({ business, membership, ...subscription, dashboard });
  });
}
