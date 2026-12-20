import { ApiError, handle, json, readJson, requireApiBusiness, str } from "@/server/api";
import { canOverride } from "@/server/auth";
import { voidSale } from "@/server/sales";

type Params = { params: Promise<{ businessId: string; saleId: string }> };

/** Voids an invoice with an audit reason. Requires financial override access. */
export async function POST(request: Request, { params }: Params): Promise<Response> {
  return handle(async () => {
    const { businessId, saleId } = await params;
    const { user, membership } = await requireApiBusiness(businessId);
    if (!canOverride(membership)) {
      throw new ApiError(403, "You do not have permission to void invoices.");
    }
    const body = await readJson(request);
    const reason =
      str(body, "reason").slice(0, 300) || "Voided by an authorized member";
    await voidSale(businessId, saleId, user._id, user.role, reason);
    return json({ _id: saleId, status: "void", reason });
  });
}
