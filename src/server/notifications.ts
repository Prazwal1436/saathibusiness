import "server-only";

import { collections, newId } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { recordAudit } from "@/server/audit";
import type {
  NotificationDoc,
  NotificationOutboxDoc,
  NotificationPrefs,
  NotificationType,
  UserRole,
} from "@/lib/types";

function weekBucket(date: Date): string {
  return String(Math.floor(date.getTime() / (7 * 24 * 60 * 60 * 1000)));
}

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

async function push(input: {
  businessId: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  severity: NotificationDoc["severity"];
  dedupeKey: string;
}): Promise<boolean> {
  const { notifications } = await collections();
  try {
    await notifications.insertOne({
      _id: await newId(),
      businessId: input.businessId,
      type: input.type,
      title: input.title,
      body: input.body,
      href: input.href,
      severity: input.severity,
      dedupeKey: input.dedupeKey,
      status: "unread",
      createdAt: new Date(),
    });
    return true;
  } catch (error) {
    // The unique (businessId, dedupeKey) index is the duplicate guard.
    if (isDuplicateKey(error)) return false;
    throw error;
  }
}

/**
 * Scans real records for events worth a reminder. Recurring reminders are
 * bucketed by week and one-off events by their source document, so running
 * this repeatedly cannot spam the same alert.
 */
export async function generateNotifications(
  businessId: string,
): Promise<{ created: number }> {
  const {
    billingOccurrences,
    businesses,
    complianceEvents,
    missingBillCases,
    orders,
    products,
    sales,
    serviceContracts,
    sharedInvoices,
  } = await collections();

  const business = await businesses.findOne({ _id: businessId });
  if (!business) throw new Error("Business not found.");

  const now = new Date();
  const week = weekBucket(now);
  let created = 0;

  const openSales = await sales
    .find({
      businessId,
      status: "posted",
      $expr: { $lt: ["$paidAmount", "$total"] },
    })
    .sort({ date: 1 })
    .limit(100)
    .toArray();
  for (const sale of openSales) {
    const overdueAt = new Date(sale.date.getTime() + 30 * 24 * 60 * 60 * 1000);
    if (overdueAt >= now) continue;
    if (
      await push({
        businessId,
        type: "overdue_payment",
        title: `Overdue: ${sale.invoiceNumber}`,
        body: `${sale.customerName} owes ${formatPaisa(sale.total - sale.paidAmount)} (due since ${formatDate(overdueAt)}).`,
        href: `/business/${businessId}/sales/${sale._id}`,
        severity: "warning",
        dedupeKey: `overdue_payment:${sale._id}:${week}`,
      })
    ) {
      created += 1;
    }
  }

  const pending = await billingOccurrences
    .find({ businessId, status: "pending" })
    .limit(100)
    .toArray();
  for (const occurrence of pending) {
    if (
      await push({
        businessId,
        type: "service_billing",
        title: "Service invoice pending",
        body: `A recurring period from ${formatDate(occurrence.periodStart)} is ready to bill (${formatPaisa(occurrence.total)}).`,
        href: `/business/${businessId}/services`,
        severity: "info",
        dedupeKey: `service_billing:${occurrence._id}:${week}`,
      })
    ) {
      created += 1;
    }
  }

  const low = await products
    .find({
      businessId,
      status: "active",
      reorderLevel: { $gt: 0 },
      $expr: { $lte: ["$stockQty", "$reorderLevel"] },
    })
    .limit(100)
    .toArray();
  for (const product of low) {
    if (
      await push({
        businessId,
        type: "low_stock",
        title: `Low stock: ${product.name}`,
        body: `${product.stockQty} ${product.unit} left (reorder at ${product.reorderLevel}).`,
        href: `/business/${businessId}/inventory`,
        severity: "warning",
        dedupeKey: `low_stock:${product._id}:${week}`,
      })
    ) {
      created += 1;
    }
  }

  const soon = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  const deliveries = await orders
    .find({
      businessId,
      dueDate: { $gte: now, $lte: soon },
      status: { $nin: ["closed", "cancelled", "fulfilled"] },
    })
    .limit(100)
    .toArray();
  for (const order of deliveries) {
    if (
      await push({
        businessId,
        type: "upcoming_delivery",
        title: `Delivery due: ${order.orderNumber}`,
        body: `${order.customerName} · ${formatPaisa(order.total)} due ${formatDate(order.dueDate)}.`,
        href: `/business/${businessId}/orders/${order._id}`,
        severity: "info",
        dedupeKey: `upcoming_delivery:${order._id}:${order.dueDate?.toISOString().slice(0, 10)}`,
      })
    ) {
      created += 1;
    }
  }

  const disputed = await sharedInvoices
    .find({ supplierBusinessId: businessId, status: "disputed" })
    .limit(50)
    .toArray();
  for (const share of disputed) {
    if (
      await push({
        businessId,
        type: "supplier_discrepancy",
        title: `Disputed invoice ${share.saleNumber}`,
        body: share.disputeNote || "The receiving business disputed this shared invoice.",
        href: `/business/${businessId}/network`,
        severity: "warning",
        dedupeKey: `network_dispute:${share._id}`,
      })
    ) {
      created += 1;
    }
  }

  const escalated = await missingBillCases
    .find({ businessId, status: "escalated" })
    .limit(50)
    .toArray();
  for (const entry of escalated) {
    if (
      await push({
        businessId,
        type: "supplier_discrepancy",
        title: `Supplier bill unresolved: ${entry.reference}`,
        body: `${entry.productName} · ${entry.supplierName || "unknown supplier"} needs documents.`,
        href: `/business/${businessId}/missing-bills`,
        severity: "warning",
        dedupeKey: `missing_bill:${entry._id}`,
      })
    ) {
      created += 1;
    }
  }

  const deadlineSoon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const deadlines = await complianceEvents
    .find({ businessId, status: "open", dueDate: { $lte: deadlineSoon } })
    .limit(100)
    .toArray();
  for (const event of deadlines) {
    if (
      await push({
        businessId,
        type: "compliance_deadline",
        title: `${event.category.replace(/_/g, " ")}: ${event.title}`,
        body: `Due ${formatDate(event.dueDate)}${event.notes ? ` · ${event.notes}` : ""}.`,
        href: `/business/${businessId}/compliance`,
        severity: event.dueDate < now ? "critical" : "warning",
        dedupeKey: `compliance:${event._id}:${event.dueDate.toISOString().slice(0, 10)}`,
      })
    ) {
      created += 1;
    }
  }

  const renewalSoon = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const renewals = await serviceContracts
    .find({ businessId, status: "active", endDate: { $gte: now, $lte: renewalSoon } })
    .limit(50)
    .toArray();
  for (const contract of renewals) {
    if (
      await push({
        businessId,
        type: "compliance_deadline",
        title: `Contract renewal: ${contract.title}`,
        body: `${contract.customerName} · renews on ${formatDate(contract.endDate)}.`,
        href: `/business/${businessId}/services`,
        severity: "info",
        dedupeKey: `renewal:${contract._id}:${contract.endDate?.toISOString().slice(0, 10)}`,
      })
    ) {
      created += 1;
    }
  }

  await queueExternalNotifications(businessId);
  return { created };
}

/** Queues external channels for unread alerts, honouring business preferences. */
export async function queueExternalNotifications(
  businessId: string,
): Promise<void> {
  const { businesses, notificationOutbox, notifications } = await collections();
  const business = await businesses.findOne({ _id: businessId });
  const prefs = business?.notificationPrefs;
  if (!business || !prefs) return;

  const channels: { channel: NotificationOutboxDoc["channel"]; destination: string }[] = [];
  if (prefs.email && business.email) {
    channels.push({ channel: "email", destination: business.email });
  }
  if (prefs.sms && business.phone) {
    channels.push({ channel: "sms", destination: business.phone });
  }
  if (prefs.push) {
    channels.push({ channel: "push", destination: "in-app-device" });
  }
  if (channels.length === 0) return;

  const unread = await notifications
    .find({ businessId, status: "unread" })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();

  const now = new Date();
  for (const notification of unread) {
    for (const entry of channels) {
      try {
        await notificationOutbox.insertOne({
          _id: await newId(),
          businessId,
          notificationId: notification._id,
          channel: entry.channel,
          destination: entry.destination,
          title: notification.title,
          body: notification.body,
          status: "pending",
          attempts: 0,
          nextAttemptAt: now,
          lastError: "",
          createdAt: now,
          updatedAt: now,
        });
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
      }
    }
  }
}

function providerConfigured(channel: NotificationOutboxDoc["channel"]): boolean {
  if (channel === "email") return Boolean(process.env.SMTP_URL);
  if (channel === "sms") return Boolean(process.env.SMS_API_KEY);
  return Boolean(process.env.PUSH_KEY);
}

/**
 * Attempts due outbox rows. With no provider configured the row is marked
 * skipped once (no pointless retries). Adapter errors retry with backoff up to
 * five attempts, then fail.
 */
export async function processNotificationOutbox(
  businessId: string,
  limit = 50,
): Promise<{ sent: number; skipped: number; retried: number; failed: number }> {
  const { notificationOutbox } = await collections();
  const due = await notificationOutbox
    .find({
      businessId,
      status: "pending",
      nextAttemptAt: { $lte: new Date() },
    })
    .sort({ nextAttemptAt: 1 })
    .limit(limit)
    .toArray();

  const sent = 0;
  let skipped = 0;
  let retried = 0;
  let failed = 0;

  for (const item of due) {
    const now = new Date();
    if (!providerConfigured(item.channel)) {
      await notificationOutbox.updateOne(
        { _id: item._id },
        {
          $set: {
            status: "skipped",
            lastError: `No ${item.channel} provider is configured.`,
            updatedAt: now,
          },
        },
      );
      skipped += 1;
      continue;
    }

    const attempts = item.attempts + 1;
    if (attempts >= 5) {
      await notificationOutbox.updateOne(
        { _id: item._id },
        {
          $set: {
            status: "failed",
            attempts,
            lastError: "Retry limit reached.",
            updatedAt: now,
          },
        },
      );
      failed += 1;
      continue;
    }

    const backoffMinutes = Math.min(60, 2 ** attempts);
    await notificationOutbox.updateOne(
      { _id: item._id },
      {
        $set: {
          attempts,
          lastError: "Delivery adapter is not implemented for this provider.",
          nextAttemptAt: new Date(now.getTime() + backoffMinutes * 60_000),
          updatedAt: now,
        },
      },
    );
    retried += 1;
  }

  return { sent, skipped, retried, failed };
}

export async function markNotification(input: {
  businessId: string;
  notificationId: string;
  status: "read" | "dismissed";
}): Promise<void> {
  const { notifications } = await collections();
  await notifications.updateOne(
    { _id: input.notificationId, businessId: input.businessId },
    { $set: { status: input.status } },
  );
}

export async function updateNotificationPrefs(input: {
  businessId: string;
  prefs: NotificationPrefs;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { businesses } = await collections();
  await businesses.updateOne(
    { _id: input.businessId },
    { $set: { notificationPrefs: input.prefs, updatedAt: new Date() } },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "notification.prefs",
    targetType: "business",
    targetId: input.businessId,
    meta: { ...input.prefs },
  });
}
