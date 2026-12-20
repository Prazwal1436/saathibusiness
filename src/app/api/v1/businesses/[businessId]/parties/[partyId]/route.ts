import { collections } from "@/lib/collections";
import { toPaisa } from "@/lib/money";
import type { PartyRole } from "@/lib/types";
import {
  ApiError,
  handle,
  json,
  num,
  readJson,
  requireApiBusiness,
  requirePermission,
  str,
} from "@/server/api";
import { recordAudit } from "@/server/audit";

type Params = { params: Promise<{ businessId: string; partyId: string }> };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** One contact with their recent sales, purchases and payments. */
export async function GET(_request: Request, { params }: Params): Promise<Response> {
  return handle(async () => {
    const { businessId, partyId } = await params;
    await requireApiBusiness(businessId);
    const { parties, sales, purchases, payments } = await collections();
    const party = await parties.findOne({ _id: partyId, businessId });
    if (!party) throw new ApiError(404, "Contact not found.");
    const [recentSales, recentPurchases, recentPayments] = await Promise.all([
      sales.find({ businessId, customerId: partyId }).sort({ date: -1 }).limit(10).toArray(),
      purchases.find({ businessId, supplierId: partyId }).sort({ date: -1 }).limit(10).toArray(),
      payments.find({ businessId, partyId }).sort({ date: -1 }).limit(10).toArray(),
    ]);
    return json({
      party: {
        ...party,
        receivable: party.balance > 0 ? party.balance : 0,
        payable: party.balance < 0 ? -party.balance : 0,
      },
      recentSales,
      recentPurchases,
      recentPayments,
    });
  });
}

/** Updates contact details and customer/supplier terms. */
export async function PATCH(request: Request, { params }: Params): Promise<Response> {
  return handle(async () => {
    const { businessId, partyId } = await params;
    const { user, membership } = await requireApiBusiness(businessId);
    requirePermission(membership, "sales", "You do not have permission to edit contacts.");

    const body = await readJson(request);
    const { parties } = await collections();
    const existing = await parties.findOne({ _id: partyId, businessId });
    if (!existing) throw new ApiError(404, "Contact not found.");

    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (body.name !== undefined) {
      const name = str(body, "name");
      if (name.length < 2 || name.length > 90) throw new ApiError(400, "Enter a valid name.");
      set.name = name;
    }
    if (body.phone !== undefined) set.phone = str(body, "phone").slice(0, 30);
    if (body.email !== undefined) {
      const email = str(body, "email").slice(0, 120);
      if (email && !EMAIL.test(email)) throw new ApiError(400, "Enter a valid email address.");
      set.email = email;
    }
    if (body.address !== undefined) set.address = str(body, "address").slice(0, 180);
    if (body.pan !== undefined) set.pan = str(body, "pan").slice(0, 40);
    if (body.roles !== undefined) {
      const raw = Array.isArray(body.roles) ? body.roles : [body.roles];
      const roles = raw.filter(
        (role): role is PartyRole => role === "customer" || role === "supplier",
      );
      if (roles.length > 0) set.roles = [...new Set(roles)];
    }
    if (body.customerType !== undefined) set.customerType = str(body, "customerType");
    if (body.priceLevel !== undefined) {
      set.priceLevel = str(body, "priceLevel") === "wholesale" ? "wholesale" : "retail";
    }
    if (body.discountPercent !== undefined) {
      set.discountPercent = Math.min(100, Math.max(0, num(body, "discountPercent")));
    }
    if (body.paymentTermsDays !== undefined) {
      set.paymentTermsDays = Math.min(365, Math.max(0, num(body, "paymentTermsDays")));
    }
    if (body.creditDays !== undefined) {
      set.creditDays = Math.min(365, Math.max(0, num(body, "creditDays")));
    }
    if (body.creditLimit !== undefined) set.creditLimit = toPaisa(str(body, "creditLimit"));
    if (body.customerNotes !== undefined) set.customerNotes = str(body, "customerNotes").slice(0, 500);
    if (body.supplierNotes !== undefined) set.supplierNotes = str(body, "supplierNotes").slice(0, 500);
    if (body.contactName !== undefined) set.contactName = str(body, "contactName").slice(0, 90);

    await parties.updateOne({ _id: partyId, businessId }, { $set: set });
    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "party.update",
      targetType: "party",
      targetId: partyId,
      meta: { name: set.name ?? existing.name },
    });
    return json(await parties.findOne({ _id: partyId }));
  });
}
