import { collections } from "@/lib/collections";
import { ApiError, handle, json, requireApiBusiness } from "@/server/api";

type Params = { params: Promise<{ businessId: string; saleId: string }> };

/** One invoice with the payments applied to it. */
export async function GET(_request: Request, { params }: Params): Promise<Response> {
  return handle(async () => {
    const { businessId, saleId } = await params;
    await requireApiBusiness(businessId);
    const { sales, payments } = await collections();
    const sale = await sales.findOne({ _id: saleId, businessId });
    if (!sale) throw new ApiError(404, "Invoice not found.");
    const relatedPayments = await payments
      .find({ businessId, referenceType: "sale", referenceId: saleId })
      .sort({ date: -1 })
      .toArray();
    return json({ sale, payments: relatedPayments });
  });
}
