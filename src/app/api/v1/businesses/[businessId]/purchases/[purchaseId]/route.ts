import { collections } from "@/lib/collections";
import { ApiError, handle, json, requireApiBusiness } from "@/server/api";

type Params = { params: Promise<{ businessId: string; purchaseId: string }> };

/** One supplier bill with its settlement history. */
export async function GET(_request: Request, { params }: Params): Promise<Response> {
  return handle(async () => {
    const { businessId, purchaseId } = await params;
    await requireApiBusiness(businessId);
    const { purchases, payments } = await collections();
    const purchase = await purchases.findOne({ _id: purchaseId, businessId });
    if (!purchase) throw new ApiError(404, "Purchase not found.");
    const relatedPayments = await payments
      .find({ businessId, referenceType: "purchase", referenceId: purchaseId })
      .sort({ date: -1 })
      .toArray();
    return json({ purchase, payments: relatedPayments });
  });
}
