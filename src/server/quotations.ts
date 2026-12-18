import "server-only";

import { collections, newId } from "@/lib/collections";
import type { OrderDoc, UserRole } from "@/lib/types";
import { recordAudit } from "@/server/audit";
import { buildLines, type RawLine } from "@/server/documents";
import { createProject } from "@/server/projects";
import { nextQuotationNumber } from "@/server/sequences";

export interface CreateQuotationInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  customerId: string | null;
  rawLines: RawLine[];
  validUntil: Date | null;
  paymentTerms: string;
  expectedDeliveryAt: Date | null;
  specifications: string;
  notes: string;
}

/**
 * A quotation is an order-shaped document in the quoted state. It does not
 * move stock, reserve anything, post revenue or issue a tax invoice.
 */
export async function createQuotation(
  input: CreateQuotationInput,
): Promise<OrderDoc> {
  const { orders, parties } = await collections();

  let customer = null;
  if (input.customerId) {
    customer = await parties.findOne({
      _id: input.customerId,
      businessId: input.businessId,
    });
    if (!customer) throw new Error("Customer not found in this business.");
  }

  const built = await buildLines(input.businessId, input.rawLines);
  const now = new Date();
  const quotationNumber = await nextQuotationNumber(input.businessId);

  const doc: OrderDoc = {
    _id: await newId(),
    businessId: input.businessId,
    orderNumber: quotationNumber,
    channel: "counter",
    customerId: customer?._id ?? null,
    customerName: customer?.name ?? "Walk-in customer",
    status: "quoted",
    lines: built.lines,
    subtotal: built.subtotal,
    taxAmount: built.taxAmount,
    total: built.total,
    advancePaid: 0,
    dueDate: null,
    notes: input.notes,
    invoiceId: null,
    quotationNumber,
    quotationStatus: "sent",
    validUntil: input.validUntil,
    paymentTerms: input.paymentTerms,
    expectedDeliveryAt: input.expectedDeliveryAt,
    specifications: input.specifications,
    stockReservedAt: null,
    fulfillmentLockAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: input.userId,
  };
  await orders.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "quotation.create",
    targetType: "quotation",
    targetId: doc._id,
    meta: { quotationNumber, total: doc.total },
  });

  return doc;
}

export async function decideQuotation(input: {
  businessId: string;
  quotationId: string;
  approved: boolean;
  note: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { orders } = await collections();
  const order = await orders.findOne({
    _id: input.quotationId,
    businessId: input.businessId,
  });
  if (!order?.quotationNumber) throw new Error("Quotation not found.");
  if (order.quotationStatus === "converted") {
    throw new Error("This quotation was already converted.");
  }

  const now = new Date();
  await orders.updateOne(
    { _id: order._id, businessId: input.businessId },
    {
      $set: {
        quotationStatus: input.approved ? "approved" : "rejected",
        updatedAt: now,
        ...(input.note
          ? { notes: `${order.notes}\n${input.note}`.trim() }
          : {}),
      },
    },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: input.approved ? "quotation.approve" : "quotation.reject",
    targetType: "quotation",
    targetId: order._id,
    meta: { note: input.note },
  });
}

export interface ConvertQuotationResult {
  href: string;
  message: string;
}

/** Approved quotations become an order, a project or a recurring contract. */
export async function convertQuotation(input: {
  businessId: string;
  quotationId: string;
  target: "order" | "project" | "service_contract";
  userId: string;
  userRole: UserRole;
}): Promise<ConvertQuotationResult> {
  const { orders, serviceContracts } = await collections();
  const order = await orders.findOne({
    _id: input.quotationId,
    businessId: input.businessId,
  });
  if (!order?.quotationNumber) throw new Error("Quotation not found.");
  if (order.quotationStatus !== "approved") {
    throw new Error("The customer must approve the quotation first.");
  }

  const now = new Date();

  if (input.target === "order") {
    await orders.updateOne(
      { _id: order._id, businessId: input.businessId },
      {
        $set: {
          status: "confirmed",
          quotationStatus: "converted",
          updatedAt: now,
        },
      },
    );
    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "quotation.convert_order",
      targetType: "quotation",
      targetId: order._id,
    });
    return {
      href: `/business/${input.businessId}/orders/${order._id}`,
      message: "Converted to a confirmed order.",
    };
  }

  if (input.target === "project") {
    const project = await createProject({
      businessId: input.businessId,
      userId: input.userId,
      userRole: input.userRole,
      name: `${order.customerName} · ${order.quotationNumber}`,
      customerId: order.customerId,
      contractValue: order.total,
      budget: 0,
      startDate: now,
      endDate: order.expectedDeliveryAt ?? null,
      deliverables: order.specifications ?? "",
      assignedStaff: "",
      notes: `From quotation ${order.quotationNumber}`,
      milestones: [
        { name: "Contract value", amount: order.total, dueDate: null },
      ],
    });
    await orders.updateOne(
      { _id: order._id, businessId: input.businessId },
      { $set: { quotationStatus: "converted", status: "closed", updatedAt: now } },
    );
    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "quotation.convert_project",
      targetType: "quotation",
      targetId: order._id,
      meta: { projectId: project._id },
    });
    return {
      href: `/business/${input.businessId}/projects`,
      message: `Project ${project.projectNumber} created.`,
    };
  }

  if (!order.customerId) {
    throw new Error("Link a customer before creating a service contract.");
  }
  const contractId = await newId();
  const taxRate =
    order.subtotal > 0 ? Math.round((order.taxAmount / order.subtotal) * 100) : 0;
  await serviceContracts.insertOne({
    _id: contractId,
    businessId: input.businessId,
    customerId: order.customerId,
    customerName: order.customerName,
    title: `Service · ${order.quotationNumber}`,
    amount: order.subtotal,
    taxRate,
    interval: "monthly",
    customIntervalDays: null,
    startDate: now,
    endDate: null,
    billingDay: Math.min(28, now.getDate()),
    dueDays: 7,
    renewalNote: order.paymentTerms ?? "",
    status: "active",
    nextBillingAt: now,
    lastBilledAt: null,
    notes: `Converted from quotation ${order.quotationNumber}`,
    createdAt: now,
    updatedAt: now,
  });
  await orders.updateOne(
    { _id: order._id, businessId: input.businessId },
    { $set: { quotationStatus: "converted", status: "closed", updatedAt: now } },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "quotation.convert_contract",
    targetType: "quotation",
    targetId: order._id,
    meta: { contractId },
  });
  return {
    href: `/business/${input.businessId}/services`,
    message: "Recurring service contract created.",
  };
}
