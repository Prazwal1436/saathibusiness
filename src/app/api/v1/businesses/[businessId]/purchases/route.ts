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
  bool,
} from "@/server/api";
import { createPurchase } from "@/server/purchases";

const PAYMENT_METHODS: PaymentMethod[] = [
  "cash",
  "bank",
  "qr",
  "wallet",
  "fonepay",
  "credit",
];

function paymentMethod(value: string): PaymentMethod {
  return (PAYMENT_METHODS as string[]).includes(value)
    ? (value as PaymentMethod)
    : "cash";
}

/** Supplier bill register. */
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
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");

    const filter: Record<string, unknown> = { businessId };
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
        { supplierName: { $regex: pattern, $options: "i" } },
      ];
    }

    const { purchases } = await collections();
    const [items, total] = await Promise.all([
      purchases.find(filter).sort({ date: -1 }).skip(offset).limit(limit).toArray(),
      purchases.countDocuments(filter),
    ]);
    return json({ items, total, limit, offset });
  });
}

/** Records a supplier bill: stock in, payable and input VAT in one posting. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    const { user, membership } = await requireApiBusiness(businessId);
    requirePermission(membership, "purchases", "You do not have permission to record purchases.");

    const body = await readJson(request);
    const rawLines = parseApiLines(body);
    if (rawLines.length === 0) throw new ApiError(400, "Add at least one item to the bill.");

    const paidRaw = str(body, "paidAmount");
    const dueDateRaw = str(body, "dueDate");
    const dateRaw = str(body, "date");
    const supplierInvoiceDateRaw = str(body, "supplierInvoiceDate");

    const purchase = await createPurchase({
      businessId,
      branchId: str(body, "branchId") || null,
      userId: user._id,
      userRole: user.role,
      supplierId: str(body, "supplierId") || null,
      supplierName: str(body, "supplierName"),
      supplierPan: str(body, "supplierPan"),
      supplierInvoiceNumber: str(body, "supplierInvoiceNumber"),
      supplierInvoiceDate: supplierInvoiceDateRaw ? new Date(supplierInvoiceDateRaw) : null,
      rawLines,
      paymentMethod: paymentMethod(str(body, "paymentMethod")),
      paidAmount: paidRaw ? toPaisa(paidRaw) : undefined,
      transportCost: toPaisa(str(body, "transportCost")),
      otherCharges: toPaisa(str(body, "otherCharges")),
      dueDate: dueDateRaw ? new Date(dueDateRaw) : null,
      goodsType: str(body, "goodsType") === "imported" ? "imported" : "domestic",
      capitalGoods: bool(body, "capitalGoods"),
      inputVatEligible: bool(body, "inputVatEligible", true),
      notes: str(body, "notes").slice(0, 240),
      date: dateRaw ? new Date(dateRaw) : undefined,
    });
    return json(purchase, 201);
  });
}
