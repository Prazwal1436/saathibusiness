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
import { recordExpense } from "@/server/expenses";

const METHODS = ["cash", "bank", "qr", "wallet", "fonepay"] as const;
type Method = (typeof METHODS)[number];

function parseMethod(raw: string): Method {
  return (METHODS as readonly string[]).includes(raw) ? (raw as Method) : "cash";
}

/** Expense register. */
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
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");

    const filter: Record<string, unknown> = { businessId };
    if (status) filter.status = status;
    if (from || to) {
      filter.date = {
        ...(from ? { $gte: new Date(from) } : {}),
        ...(to ? { $lte: new Date(to) } : {}),
      };
    }
    if (q) {
      const pattern = likePattern(q);
      filter.$or = [
        { category: { $regex: pattern, $options: "i" } },
        { description: { $regex: pattern, $options: "i" } },
      ];
    }

    const { expenses } = await collections();
    const [items, total] = await Promise.all([
      expenses.find(filter).sort({ date: -1 }).skip(offset).limit(limit).toArray(),
      expenses.countDocuments(filter),
    ]);
    return json({ items, total, limit, offset });
  });
}

/** Records an expense; large ones wait for approval like on the web. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    const { user, membership } = await requireApiBusiness(businessId);
    if (!canManageFinance(membership)) {
      throw new ApiError(403, "You do not have permission to record expenses.");
    }

    const body = await readJson(request);
    const amount = toPaisa(str(body, "amount"));
    if (amount <= 0) throw new ApiError(400, "Enter an amount greater than zero.");
    const description = str(body, "description");
    if (description.length < 2) throw new ApiError(400, "Describe the expense.");
    const dateRaw = str(body, "date");

    const expense = await recordExpense({
      businessId,
      userId: user._id,
      userRole: user.role,
      branchId: str(body, "branchId") || null,
      category: str(body, "category").slice(0, 60) || "Operating expense",
      description: description.slice(0, 160),
      amount,
      method: parseMethod(str(body, "method")),
      date: dateRaw ? new Date(dateRaw) : new Date(),
      projectId: str(body, "projectId") || null,
      orderId: str(body, "orderId") || null,
      receiptReference: str(body, "receiptReference").slice(0, 300),
    });
    return json(expense, 201);
  });
}
