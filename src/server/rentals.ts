import "server-only";

import { collections, newId } from "@/lib/collections";
import { addDays } from "@/lib/dates";
import { withTransaction } from "@/lib/db";
import type { RentalDoc, RentalStatus, UserRole } from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { createSale } from "@/server/sales";
import { nextSequence } from "@/server/sequences";

const LIVE_STATUSES: RentalStatus[] = ["reserved", "out", "late"];

export interface CreateRentalInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  productId: string | null;
  itemName: string;
  qty: number;
  startDate: Date;
  endDate: Date;
  rateAmount: number;
  deposit: number;
  conditionOut: string;
  notes: string;
}

async function assertAvailable(
  businessId: string,
  productId: string | null,
  startDate: Date,
  endDate: Date,
  excludeId?: string,
): Promise<void> {
  if (!productId) return;
  const { rentals } = await collections();
  const overlap = await rentals.findOne({
    businessId,
    productId,
    status: { $in: LIVE_STATUSES },
    startDate: { $lt: endDate },
    endDate: { $gt: startDate },
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  });
  if (overlap) {
    throw new Error("This item is already reserved or out for those dates.");
  }
}

export async function createRental(input: CreateRentalInput): Promise<RentalDoc> {
  if (input.qty <= 0) throw new Error("Enter a quantity greater than zero.");
  if (input.endDate <= input.startDate) {
    throw new Error("The return date must be after the pickup date.");
  }
  if (input.rateAmount < 0 || input.deposit < 0) {
    throw new Error("Rent and deposit cannot be negative.");
  }

  const { parties, rentals } = await collections();
  let customer = null;
  if (input.customerId) {
    customer = await parties.findOne({
      _id: input.customerId,
      businessId: input.businessId,
    });
    if (!customer) throw new Error("Customer not found in this business.");
  }

  await assertAvailable(
    input.businessId,
    input.productId,
    input.startDate,
    input.endDate,
  );

  const now = new Date();
  const year = now.getFullYear();
  const sequence = await nextSequence(input.businessId, `rental:${year}`);

  const doc: RentalDoc = {
    _id: await newId(),
    businessId: input.businessId,
    rentalNumber: `RNT-${year}-${String(sequence).padStart(4, "0")}`,
    customerId: customer?._id ?? null,
    customerName: customer?.name ?? (input.customerName || "Walk-in customer"),
    customerPhone: input.customerPhone,
    productId: input.productId,
    itemName: input.itemName,
    qty: input.qty,
    startDate: input.startDate,
    endDate: input.endDate,
    returnedAt: null,
    rateAmount: Math.round(input.rateAmount),
    deposit: Math.round(input.deposit),
    status: "reserved",
    conditionOut: input.conditionOut,
    conditionIn: "",
    extensionDays: 0,
    extraCharge: 0,
    lateFee: 0,
    damageCharge: 0,
    depositRefunded: 0,
    depositForfeited: 0,
    invoiceId: null,
    notes: input.notes,
    createdAt: now,
    updatedAt: now,
    createdBy: input.userId,
  };
  await rentals.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "rental.create",
    targetType: "rental",
    targetId: doc._id,
    meta: { rentalNumber: doc.rentalNumber, itemName: doc.itemName },
  });

  return doc;
}

/** Hands the item over and records the refundable deposit as a liability. */
export async function checkoutRental(input: {
  businessId: string;
  rentalId: string;
  depositMethod: "cash" | "bank" | "qr" | "wallet" | "fonepay";
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  await withTransaction(async (session) => {
    const { rentals } = await collections();
    const rental = await rentals.findOne(
      { _id: input.rentalId, businessId: input.businessId },
      { session },
    );
    if (!rental) throw new Error("Rental not found.");
    if (rental.status !== "reserved") {
      throw new Error("Only a reserved rental can be handed over.");
    }

    if (rental.deposit > 0) {
      await ensureChartOfAccounts(input.businessId, session);
      const tender =
        input.depositMethod === "cash"
          ? ACCOUNT.cash
          : input.depositMethod === "wallet"
            ? ACCOUNT.wallet
            : ACCOUNT.bank;
      await postJournal(
        {
          businessId: input.businessId,
          date: new Date(),
          memo: `Security deposit ${rental.rentalNumber}`,
          sourceType: "payment",
          sourceId: rental._id,
          lines: [
            { code: tender, debit: rental.deposit },
            { code: ACCOUNT.securityDeposits, credit: rental.deposit },
          ],
        },
        session,
      );
    }

    await rentals.updateOne(
      { _id: rental._id, businessId: input.businessId },
      { $set: { status: "out", updatedAt: new Date() } },
      { session },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "rental.checkout",
      targetType: "rental",
      targetId: rental._id,
      meta: { deposit: rental.deposit, method: input.depositMethod },
      session,
    });
  });
}

export async function extendRental(input: {
  businessId: string;
  rentalId: string;
  days: number;
  extraCharge: number;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  if (input.days <= 0) throw new Error("Enter at least one extra day.");
  const { rentals } = await collections();
  const rental = await rentals.findOne({
    _id: input.rentalId,
    businessId: input.businessId,
  });
  if (!rental) throw new Error("Rental not found.");
  if (rental.status !== "out" && rental.status !== "late") {
    throw new Error("Only an item that is out can be extended.");
  }

  const nextEnd = addDays(rental.endDate, input.days);
  await assertAvailable(
    input.businessId,
    rental.productId,
    rental.endDate,
    nextEnd,
    rental._id,
  );

  await rentals.updateOne(
    { _id: rental._id, businessId: input.businessId },
    {
      $set: { endDate: nextEnd, updatedAt: new Date() },
      $inc: {
        extensionDays: input.days,
        extraCharge: Math.max(0, Math.round(input.extraCharge)),
      },
    },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "rental.extend",
    targetType: "rental",
    targetId: rental._id,
    meta: { days: input.days, extraCharge: input.extraCharge },
  });
}

/**
 * Takes the item back: refunds the deposit minus agreed charges and releases
 * the deposit liability. Rent itself is billed on its own invoice.
 */
export async function returnRental(input: {
  businessId: string;
  rentalId: string;
  conditionIn: string;
  lateFee: number;
  damageCharge: number;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  await withTransaction(async (session) => {
    const { rentals } = await collections();
    const rental = await rentals.findOne(
      { _id: input.rentalId, businessId: input.businessId },
      { session },
    );
    if (!rental) throw new Error("Rental not found.");
    if (rental.status === "returned" || rental.status === "cancelled") {
      throw new Error("This rental is already closed.");
    }

    const lateFee = Math.max(0, Math.round(input.lateFee));
    const damageCharge = Math.max(0, Math.round(input.damageCharge));
    const charges = lateFee + damageCharge;
    const refund = Math.max(0, rental.deposit - charges);
    const forfeited = rental.deposit - refund;

    if (rental.deposit > 0 || forfeited > 0) {
      await ensureChartOfAccounts(input.businessId, session);
      await postJournal(
        {
          businessId: input.businessId,
          date: new Date(),
          memo: `Deposit settlement ${rental.rentalNumber}`,
          sourceType: "payment",
          sourceId: rental._id,
          lines: [
            { code: ACCOUNT.securityDeposits, debit: rental.deposit },
            ...(refund > 0 ? [{ code: ACCOUNT.cash, credit: refund }] : []),
            ...(forfeited > 0
              ? [{ code: ACCOUNT.service, credit: forfeited }]
              : []),
          ],
        },
        session,
      );
    }

    const now = new Date();
    await rentals.updateOne(
      { _id: rental._id, businessId: input.businessId },
      {
        $set: {
          status: "returned",
          returnedAt: now,
          conditionIn: input.conditionIn,
          lateFee,
          damageCharge,
          depositRefunded: refund,
          depositForfeited: forfeited,
          updatedAt: now,
        },
      },
      { session },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "rental.return",
      targetType: "rental",
      targetId: rental._id,
      meta: { refund, forfeited, lateFee, damageCharge },
      session,
    });
  });
}

/** Bills rent + extensions as a service invoice and links it to the rental. */
export async function invoiceRental(input: {
  businessId: string;
  rentalId: string;
  userId: string;
  userRole: UserRole;
}): Promise<string> {
  const { rentals } = await collections();
  const rental = await rentals.findOne({
    _id: input.rentalId,
    businessId: input.businessId,
  });
  if (!rental) throw new Error("Rental not found.");
  if (rental.invoiceId) throw new Error("This rental was already invoiced.");
  if (!rental.customerId) throw new Error("Link a customer before invoicing.");
  const amount = rental.rateAmount + rental.extraCharge;
  if (amount <= 0) throw new Error("Enter the agreed rent first.");

  const sale = await createSale({
    businessId: input.businessId,
    userId: input.userId,
    userRole: input.userRole,
    customerId: rental.customerId,
    rawLines: [
      {
        productId: "",
        name: `Rental: ${rental.itemName} (${rental.rentalNumber})`,
        qty: 1,
        unitPrice: amount,
        taxRate: 0,
        discount: 0,
      },
    ],
    paymentMethod: "credit",
    paidAmount: 0,
    notes: `Rental ${rental.rentalNumber}`,
  });

  await rentals.updateOne(
    { _id: rental._id, businessId: input.businessId },
    { $set: { invoiceId: sale._id, updatedAt: new Date() } },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "rental.invoice",
    targetType: "rental",
    targetId: rental._id,
    meta: { invoiceId: sale._id, invoiceNumber: sale.invoiceNumber, amount },
  });

  return sale._id;
}

export async function cancelRental(input: {
  businessId: string;
  rentalId: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { rentals } = await collections();
  const rental = await rentals.findOne({
    _id: input.rentalId,
    businessId: input.businessId,
  });
  if (!rental) throw new Error("Rental not found.");
  if (rental.status !== "reserved") {
    throw new Error("Only a reservation that has not been handed over can be cancelled.");
  }
  await rentals.updateOne(
    { _id: rental._id, businessId: input.businessId },
    { $set: { status: "cancelled", updatedAt: new Date() } },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "rental.cancel",
    targetType: "rental",
    targetId: rental._id,
  });
}
