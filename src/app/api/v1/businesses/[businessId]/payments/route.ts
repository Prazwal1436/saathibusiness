import { collections } from "@/lib/collections";
import { toPaisa } from "@/lib/money";
import {
  ApiError,
  handle,
  json,
  likePattern,
  pagination,
  readJson,
  requireApiBusiness,
  str,
} from "@/server/api";
import { canManageFinance } from "@/server/auth";
import { postPayment } from "@/server/payment-ledger";

const METHODS = ["cash", "bank", "qr", "wallet", "fonepay"] as const;
type Method = (typeof METHODS)[number];

function parseMethod(raw: string): Method {
  return (METHODS as readonly string[]).includes(raw) ? (raw as Method) : "cash";
}

/** Receipts and payments, newest first. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    await requireApiBusiness(businessId);
    const url = new URL(request.url);
    const { limit, offset } = pagination(url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const direction = url.searchParams.get("direction") ?? "";

    const filter: Record<string, unknown> = { businessId };
    if (direction === "in" || direction === "out") filter.direction = direction;
    if (q) {
      const pattern = likePattern(q);
      filter.$or = [
        { partyName: { $regex: pattern, $options: "i" } },
        { number: { $regex: pattern, $options: "i" } },
        { note: { $regex: pattern, $options: "i" } },
      ];
    }

    const { payments } = await collections();
    const [items, total] = await Promise.all([
      payments.find(filter).sort({ date: -1 }).skip(offset).limit(limit).toArray(),
      payments.countDocuments(filter),
    ]);
    return json({ items, total, limit, offset });
  });
}

/** Records a receipt from a customer or a payment to a supplier. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    const { user, membership } = await requireApiBusiness(businessId);
    if (!canManageFinance(membership)) {
      throw new ApiError(403, "You do not have permission to record payments.");
    }

    const body = await readJson(request);
    const partyId = str(body, "partyId") || null;
    if (!partyId) throw new ApiError(400, "Choose a customer or supplier.");
    const direction = str(body, "direction") === "out" ? "out" : "in";
    const amount = toPaisa(str(body, "amount"));
    if (amount <= 0) throw new ApiError(400, "Enter an amount greater than zero.");

    const saleId = str(body, "saleId") || null;
    const purchaseId = str(body, "purchaseId") || null;
    const targetId = saleId ?? purchaseId;
    const referenceType = saleId ? "sale" : purchaseId ? "purchase" : "manual";

    const { payment } = await postPayment({
      businessId,
      userId: user._id,
      userRole: user.role,
      partyId,
      direction,
      method: parseMethod(str(body, "method")),
      amount,
      allocations: targetId
        ? [
            {
              targetType: saleId ? "sale" : "purchase",
              targetId,
              amount,
            },
          ]
        : [],
      referenceType,
      referenceId: targetId,
      note: str(body, "note").slice(0, 200),
      date: str(body, "date") ? new Date(str(body, "date")) : undefined,
    });
    return json(payment, 201);
  });
}
