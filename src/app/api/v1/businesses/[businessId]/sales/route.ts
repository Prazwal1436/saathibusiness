import { collections } from "@/lib/collections";
import { toPaisa } from "@/lib/money";
import type { PaymentMethod } from "@/lib/types";
import {
  ApiError,
  handle,
  json,
  likePattern,
  pagination,
  parseApiLines,
  readJson,
  requireApiBusiness,
  requirePermission,
  str,
} from "@/server/api";
import { canPostDocuments } from "@/server/auth";
import { createSale } from "@/server/sales";

const PAYMENT_METHODS: PaymentMethod[] = [
  "cash",
  "bank",
  "qr",
  "wallet",
  "fonepay",
  "credit",
];

function paymentMethod(value: string, fallback: PaymentMethod = "cash"): PaymentMethod {
  return (PAYMENT_METHODS as string[]).includes(value)
    ? (value as PaymentMethod)
    : fallback;
}

/** Invoice register, newest first. */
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
    const status = url.searchParams.get("status") ?? "";
    const customerId = url.searchParams.get("customerId") ?? "";
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");

    const filter: Record<string, unknown> = { businessId };
    if (status === "posted" || status === "void") filter.status = status;
    if (customerId) filter.customerId = customerId;
    if (from || to) {
      filter.date = {
        ...(from ? { $gte: new Date(from) } : {}),
        ...(to ? { $lte: new Date(to) } : {}),
      };
    }
    if (q) {
      const pattern = likePattern(q);
      filter.$or = [
        { invoiceNumber: { $regex: pattern, $options: "i" } },
        { customerName: { $regex: pattern, $options: "i" } },
      ];
    }

    const { sales } = await collections();
    const [items, total] = await Promise.all([
      sales.find(filter).sort({ date: -1 }).skip(offset).limit(limit).toArray(),
      sales.countDocuments(filter),
    ]);
    return json({ items, total, limit, offset });
  });
}

/** Issues an invoice through the same posting engine as the web POS. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    const { user, membership } = await requireApiBusiness(businessId);
    if (!canPostDocuments(membership)) {
      throw new ApiError(403, "You do not have permission to issue invoices.");
    }
    requirePermission(membership, "sales", "You do not have permission to issue invoices.");

    const body = await readJson(request);
    const rawLines = parseApiLines(body);
    if (rawLines.length === 0) throw new ApiError(400, "Add at least one item to the bill.");

    const splits = (Array.isArray(body.paymentSplits) ? body.paymentSplits : [])
      .map((entry) => {
        const split = (entry ?? {}) as Record<string, unknown>;
        return {
          method: paymentMethod(str(split, "method")),
          amount: toPaisa(str(split, "amount")),
        };
      })
      .filter((split) => split.amount > 0);

    const paidRaw = str(body, "paidAmount");
    const dateRaw = str(body, "date");
    const sale = await createSale({
      businessId,
      branchId: str(body, "branchId") || null,
      userId: user._id,
      userRole: user.role,
      customerId: str(body, "customerId") || null,
      rawLines,
      paymentMethod: paymentMethod(str(body, "paymentMethod")),
      paymentSplits: splits.length > 0 ? splits : undefined,
      paidAmount: paidRaw ? toPaisa(paidRaw) : undefined,
      advanceApplied: toPaisa(str(body, "advanceApplied")) || undefined,
      notes: str(body, "notes").slice(0, 240),
      date: dateRaw ? new Date(dateRaw) : undefined,
    });
    return json(sale, 201);
  });
}
