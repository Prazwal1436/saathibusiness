import "server-only";

import { collections } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import type { UserRole } from "@/lib/types";
import { recordAudit } from "@/server/audit";
import { releaseReservation, reserveStock } from "@/server/inventory";

interface Actor {
  businessId: string;
  orderId: string;
  userId: string;
  userRole: UserRole;
}

/**
 * Holds available stock for a confirmed order. All lines reserve together or
 * none do. Services and non-stock items are skipped.
 */
export async function reserveOrderStock(input: Actor): Promise<number> {
  return withTransaction(async (session) => {
    const { orders, products } = await collections();
    const order = await orders.findOne(
      { _id: input.orderId, businessId: input.businessId },
      { session },
    );
    if (!order) throw new Error("Order not found.");
    if (order.stockReservedAt) {
      throw new Error("Stock is already reserved for this order.");
    }
    if (["cancelled", "closed", "fulfilled", "draft", "quoted"].includes(order.status)) {
      throw new Error("Only a confirmed order can reserve stock.");
    }

    let reserved = 0;
    for (const line of order.lines) {
      if (!line.productId || line.qty <= 0) continue;
      const product = await products.findOne(
        { _id: line.productId, businessId: input.businessId },
        { session },
      );
      if (!product || product.kind === "service" || product.trackStock === false) {
        continue;
      }
      await reserveStock(
        {
          businessId: input.businessId,
          productId: line.productId,
          qty: line.qty,
          referenceType: "order",
          referenceId: order._id,
          referenceNumber: order.orderNumber,
          note: `Reserved for order ${order.orderNumber}`,
          createdBy: input.userId,
        },
        session,
      );
      reserved += line.qty;
    }

    await orders.updateOne(
      { _id: order._id, businessId: input.businessId },
      { $set: { stockReservedAt: new Date(), updatedAt: new Date() } },
      { session },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "order.reserve_stock",
      targetType: "order",
      targetId: order._id,
      meta: { reserved },
      session,
    });

    return reserved;
  });
}

/**
 * Releases whatever this order still holds, computed from its reservation
 * movements. Idempotent: an order with nothing held releases nothing.
 */
export async function releaseOrderStock(input: Actor): Promise<number> {
  return withTransaction(async (session) => {
    const { orders, stockMovements } = await collections();
    const order = await orders.findOne(
      { _id: input.orderId, businessId: input.businessId },
      { session },
    );
    if (!order) throw new Error("Order not found.");

    const movements = await stockMovements
      .find(
        {
          businessId: input.businessId,
          referenceType: "order",
          referenceId: order._id,
          type: { $in: ["reservation", "reservation_release"] },
        },
        { session },
      )
      .toArray();

    const net = new Map<string, number>();
    for (const movement of movements) {
      net.set(
        movement.productId,
        (net.get(movement.productId) ?? 0) + (movement.reservedQty ?? 0),
      );
    }

    let released = 0;
    for (const [productId, qty] of net) {
      if (qty <= 0) continue;
      await releaseReservation(
        {
          businessId: input.businessId,
          productId,
          qty,
          referenceType: "order",
          referenceId: order._id,
          referenceNumber: order.orderNumber,
          note: `Released for order ${order.orderNumber}`,
          createdBy: input.userId,
        },
        session,
      );
      released += qty;
    }

    await orders.updateOne(
      { _id: order._id, businessId: input.businessId },
      { $set: { stockReservedAt: null, updatedAt: new Date() } },
      { session },
    );

    if (released > 0) {
      await recordAudit({
        actorUserId: input.userId,
        actorRole: input.userRole,
        action: "order.release_stock",
        targetType: "order",
        targetId: order._id,
        meta: { released },
        session,
      });
    }

    return released;
  });
}
