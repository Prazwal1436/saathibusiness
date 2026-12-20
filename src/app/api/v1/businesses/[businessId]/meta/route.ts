import { collections } from "@/lib/collections";
import { handle, json, requireApiBusiness } from "@/server/api";
import { getBusinessSubscription } from "@/server/tenancy";

/** Reference data the app needs to render forms: branches, cash accounts, plan. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    const { business, membership } = await requireApiBusiness(businessId);
    const { branches, financialAccounts } = await collections();
    const [branchDocs, accountDocs, subscription] = await Promise.all([
      branches.find({ businessId, status: "active" }).sort({ isMain: -1, name: 1 }).toArray(),
      financialAccounts
        .find({ businessId, status: "active" })
        .sort({ type: 1, name: 1 })
        .toArray(),
      getBusinessSubscription(businessId),
    ]);
    return json({
      business,
      membership,
      ...subscription,
      branches: branchDocs,
      financialAccounts: accountDocs,
    });
  });
}
