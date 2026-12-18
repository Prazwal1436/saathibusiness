import "server-only";

import { collections, newId } from "@/lib/collections";
import type { OrderDoc, OrderStatus, PaymentMethod, UserRole } from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { postPayment } from "@/server/payment-ledger";
import { recordAudit } from "@/server/audit";
import { buildLines, type RawLine } from "@/server/documents";
import { createSale } from "@/server/sales";
import { nextOrderNumber } from "@/server/sequences";
import { releaseOrderStock, reserveOrderStock } from "@/server/order-reservations";

export interface CreateOrderInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  customerId: string | null;
  rawLines: RawLine[];
  advance: number;
  advanceMethod: PaymentMethod;
  dueDate: Date | null;
  channel?: OrderDoc["channel"];
  notes: string;
}

export async function createOrder(input: CreateOrderInput): Promise<OrderDoc> {
  const { businesses, parties, orders } = await collections();
  const business = await businesses.findOne({ _id: input.businessId });
  if (!business) throw new Error("Business not found.");
  if (business.status !== "active") {
    throw new Error("This business is suspended. Orders are paused.");
  }

  const built = await buildLines(input.businessId, input.rawLines);
  let customer = null;
  if (input.customerId) {
    customer = await parties.findOne({
      _id: input.customerId,
      businessId: input.businessId,
    });
    if (!customer) throw new Error("Customer not found in this business.");
  }

  const advance = Math.max(0, Math.min(Math.round(input.advance), built.total));
  if (advance > 0 && input.advanceMethod === "credit") {
    throw new Error("An advance must be received by cash, bank or QR.");
  }

  const now = new Date();
  const orderId = await newId();
  const orderNumber = await nextOrderNumber(input.businessId);

  const order: OrderDoc = {
    _id: orderId,
    businessId: input.businessId,
    orderNumber,
    channel: input.channel ?? "counter",
    customerId: customer?._id ?? null,
    customerName: customer?.name ?? "Walk-in customer",
    status: "confirmed",
    lines: built.lines,
    subtotal: built.subtotal,
    taxAmount: built.taxAmount,
    total: built.total,
    advancePaid: advance,
    dueDate: input.dueDate,
    notes: input.notes,
    invoiceId: null,
    fulfillmentLockAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: input.userId,
  };
  await orders.insertOne(order);

  if (advance > 0) {
    await ensureChartOfAccounts(input.businessId);
    await postJournal({
      businessId: input.businessId,
      date: now,
      memo: `Advance for order ${orderNumber}`,
      sourceType: "order",
      sourceId: orderId,
      lines: [
        {
          code: input.advanceMethod === "cash" ? ACCOUNT.cash : ACCOUNT.bank,
          debit: advance,
        },
        { code: ACCOUNT.advances, credit: advance },
      ],
    });
  }

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "order.create",
    targetType: "order",
    targetId: orderId,
    meta: { orderNumber, total: built.total, advance },
  });

  return order;
}

const MANUAL_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  draft: ["quoted", "confirmed", "cancelled"],
  quoted: ["confirmed", "cancelled"],
  confirmed: ["in_progress", "ready", "cancelled"],
  in_progress: ["ready", "cancelled"],
  ready: ["closed", "cancelled"],
  partially_fulfilled: ["closed", "cancelled"],
  fulfilled: ["closed"],
  closed: [],
  cancelled: [],
};

export async function setOrderStatus(input: {
  businessId: string;
  orderId: string;
  status: OrderStatus;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { orders } = await collections();
  const order = await orders.findOne({
    _id: input.orderId,
    businessId: input.businessId,
  });
  if (!order) throw new Error("Order not found.");
  if (!MANUAL_TRANSITIONS[order.status].includes(input.status)) {
    throw new Error(
      `An order cannot move from ${order.status.replace(/_/g, " ")} to ${input.status.replace(/_/g, " ")}.`,
    );
  }

  await orders.updateOne(
    { _id: input.orderId, businessId: input.businessId, status: order.status },
    { $set: { status: input.status, updatedAt: new Date() } },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "order.status",
    targetType: "order",
    targetId: input.orderId,
    meta: { from: order.status, to: input.status },
  });
}

export async function fulfillOrder(input: {
  businessId: string;
  orderId: string;
  userId: string;
  userRole: UserRole;
}): Promise<string> {
  const { orders } = await collections();
  const now = new Date();
  const staleBefore = new Date(now.getTime() - 5 * 60 * 1000);

  const order = await orders.findOneAndUpdate(
    {
      _id: input.orderId,
      businessId: input.businessId,
      invoiceId: null,
      status: { $nin: ["cancelled", "fulfilled", "closed", "draft", "quoted"] },
      $or: [
        { fulfillmentLockAt: null },
        { fulfillmentLockAt: { $exists: false } },
        { fulfillmentLockAt: { $lt: staleBefore } },
      ],
    },
    { $set: { fulfillmentLockAt: now, updatedAt: now } },
    { returnDocument: "after" },
  );
  if (!order) {
    throw new Error("This order cannot be fulfilled right now (already invoiced, closed or locked).");
  }

  try {
    if (order.stockReservedAt) {
      await releaseOrderStock({
        businessId: input.businessId,
        orderId: order._id,
        userId: input.userId,
        userRole: input.userRole,
      });
    }

    const sale = await createSale({
      businessId: input.businessId,
      userId: input.userId,
      userRole: input.userRole,
      customerId: order.customerId,
      rawLines: order.lines.map((line) => ({
        productId: line.productId,
        name: line.name,
        qty: line.qty,
        unitPrice: line.unitPrice,
        taxRate: line.taxRate,
        discount: line.discount,
      })),
      paymentMethod: order.advancePaid >= order.total ? "cash" : "credit",
      paidAmount: 0,
      advanceApplied: order.advancePaid,
      notes: `Fulfilled from order ${order.orderNumber}`,
    });

    await orders.updateOne(
      { _id: order._id, businessId: input.businessId },
      {
        $set: {
          invoiceId: sale._id,
          status: "fulfilled",
          fulfillmentLockAt: null,
          updatedAt: new Date(),
        },
      },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "order.fulfill",
      targetType: "order",
      targetId: order._id,
      meta: { invoiceId: sale._id, invoiceNumber: sale.invoiceNumber },
    });

    return sale._id;
  } catch (error) {
    if (order.stockReservedAt) {
      try {
        await reserveOrderStock({
          businessId: input.businessId,
          orderId: order._id,
          userId: input.userId,
          userRole: input.userRole,
        });
      } catch {
        // Stock changed while fulfilling; the owner can reserve again.
      }
    }
    await orders.updateOne(
      { _id: order._id, businessId: input.businessId },
      { $set: { fulfillmentLockAt: null } },
    );
    throw error;
  }
}

export async function cancelOrder(input: {
  businessId: string;
  orderId: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { orders } = await collections();
  const order = await orders.findOne({
    _id: input.orderId,
    businessId: input.businessId,
  });
  if (!order) throw new Error("Order not found.");
  if (order.invoiceId) {
    throw new Error("This order was already invoiced. Void the invoice instead.");
  }
  if (order.status === "cancelled") throw new Error("This order is already cancelled.");

  const now = new Date();
  if (order.stockReservedAt) {
    await releaseOrderStock({
      businessId: input.businessId,
      orderId: order._id,
      userId: input.userId,
      userRole: input.userRole,
    });
  }
  let refundPaymentId: string | null = null;
  if (order.advancePaid > 0) {
    const refund = await postPayment({
      businessId: input.businessId,
      userId: input.userId,
      userRole: input.userRole,
      partyId: order.customerId,
      direction: "out",
      method: "cash",
      amount: order.advancePaid,
      allocations: [
        {
          targetType: "advance",
          targetId: order._id,
          targetNumber: order.orderNumber,
          amount: order.advancePaid,
        },
      ],
      kind: "refund",
      referenceType: "order",
      referenceId: order._id,
      note: `Advance refund for cancelled order ${order.orderNumber}`,
    });
    refundPaymentId = refund.payment._id;
  }

  await orders.updateOne(
    { _id: order._id, businessId: input.businessId },
    {
      $set: {
        status: "cancelled",
        advancePaid: 0,
        fulfillmentLockAt: null,
        cancelledAt: now,
        refundPaymentId,
        updatedAt: now,
      },
    },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "order.cancel",
    targetType: "order",
    targetId: order._id,
    meta: { orderNumber: order.orderNumber, refunded: order.advancePaid },
  });
}
