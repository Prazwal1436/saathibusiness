import { collections, newId } from "@/lib/collections";
import { toPaisa } from "@/lib/money";
import type { PartyRole } from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import {
  ApiError,
  handle,
  json,
  likePattern,
  pagination,
  readJson,
  requireApiBusiness,
  requirePermission,
  str,
} from "@/server/api";
import { recordAudit } from "@/server/audit";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseRoles(body: Record<string, unknown>): PartyRole[] {
  const raw = body.roles;
  if (Array.isArray(raw)) {
    const roles = raw.filter((role): role is PartyRole => role === "customer" || role === "supplier");
    if (roles.length > 0) return [...new Set(roles)];
  }
  const value = str(body, "partyType");
  if (value === "supplier") return ["supplier"];
  if (value === "both") return ["customer", "supplier"];
  return ["customer"];
}

/** Customer/supplier directory with khata balances. */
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
    const role = url.searchParams.get("role") ?? "";
    const balance = url.searchParams.get("balance") ?? "";

    const filter: Record<string, unknown> = { businessId };
    if (role === "customer" || role === "supplier") filter.roles = role;
    if (balance === "receivable") filter.balance = { $gt: 0 };
    if (balance === "payable") filter.balance = { $lt: 0 };
    if (q) {
      const pattern = likePattern(q);
      filter.$or = [
        { name: { $regex: pattern, $options: "i" } },
        { phone: { $regex: pattern, $options: "i" } },
        { email: { $regex: pattern, $options: "i" } },
      ];
    }

    const { parties } = await collections();
    const [items, total] = await Promise.all([
      parties.find(filter).sort({ name: 1 }).skip(offset).limit(limit).toArray(),
      parties.countDocuments(filter),
    ]);
    return json({
      items: items.map((party) => ({
        ...party,
        receivable: party.balance > 0 ? party.balance : 0,
        payable: party.balance < 0 ? -party.balance : 0,
      })),
      total,
      limit,
      offset,
    });
  });
}

/** Adds a contact, optionally posting an opening khata balance. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    const { user, membership } = await requireApiBusiness(businessId);
    requirePermission(membership, "sales", "You do not have permission to add contacts.");

    const body = await readJson(request);
    const name = str(body, "name");
    if (name.length < 2 || name.length > 90) throw new ApiError(400, "Enter a contact name.");
    const email = str(body, "email").slice(0, 120);
    if (email && !EMAIL.test(email)) throw new ApiError(400, "Enter a valid email address.");

    const roles = parseRoles(body);
    const opening = toPaisa(str(body, "openingBalance"));
    const openingType = str(body, "openingType") === "payable" ? "payable" : "receivable";
    const balance = opening === 0 ? 0 : openingType === "receivable" ? opening : -opening;

    const now = new Date();
    const partyId = await newId();
    const { parties } = await collections();
    await parties.insertOne({
      _id: partyId,
      businessId,
      name,
      phone: str(body, "phone").slice(0, 30),
      email,
      address: str(body, "address").slice(0, 180),
      pan: str(body, "pan").slice(0, 40),
      roles,
      balance,
      customerType: roles.includes("customer") ? "regular" : undefined,
      priceLevel: roles.includes("customer") ? "retail" : undefined,
      discountPercent: 0,
      paymentTermsDays: 0,
      creditDays: 0,
      creditLimit: 0,
      createdAt: now,
      updatedAt: now,
    });

    if (opening > 0) {
      await ensureChartOfAccounts(businessId);
      await postJournal({
        businessId,
        date: now,
        memo: `Opening balance: ${name}`,
        sourceType: "opening",
        sourceId: partyId,
        lines:
          openingType === "receivable"
            ? [
                { code: ACCOUNT.receivable, debit: opening },
                { code: ACCOUNT.equity, credit: opening },
              ]
            : [
                { code: ACCOUNT.equity, debit: opening },
                { code: ACCOUNT.payable, credit: opening },
              ],
      });
    }

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "party.create",
      targetType: "party",
      targetId: partyId,
      meta: { name, roles, opening, openingType },
    });
    return json(await parties.findOne({ _id: partyId }), 201);
  });
}
