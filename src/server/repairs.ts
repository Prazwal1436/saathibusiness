import "server-only";

import { collections, newId } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import type { RepairJobDoc, RepairPart, RepairStatus, UserRole } from "@/lib/types";
import { ACCOUNT, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { moveStock } from "@/server/inventory";
import { createSale } from "@/server/sales";
import { nextRepairNumber } from "@/server/sequences";

const TRANSITIONS: Record<RepairStatus, RepairStatus[]> = {
  received: ["diagnosing", "cancelled"],
  diagnosing: ["awaiting_approval", "cancelled"],
  awaiting_approval: ["approved", "cancelled"],
  approved: ["in_progress", "cancelled"],
  in_progress: ["ready", "cancelled"],
  ready: ["delivered"],
  delivered: [],
  cancelled: [],
};

export interface CreateRepairJobInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  itemName: string;
  serialNumber: string;
  reportedProblem: string;
  conditionNotes: string;
  photoReferences: string;
  estimatedCharges: number;
  assignedTechnician: string;
  expectedCompletionAt: Date | null;
  labourCharge: number;
  taxRate: number;
  notes: string;
}

export async function createRepairJob(
  input: CreateRepairJobInput,
): Promise<RepairJobDoc> {
  const { repairJobs } = await collections();
  const now = new Date();
  const doc: RepairJobDoc = {
    _id: await newId(),
    businessId: input.businessId,
    jobNumber: await nextRepairNumber(input.businessId),
    customerId: input.customerId,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    itemName: input.itemName,
    serialNumber: input.serialNumber,
    reportedProblem: input.reportedProblem,
    conditionNotes: input.conditionNotes,
    photoReferences: input.photoReferences,
    estimatedCharges: input.estimatedCharges,
    assignedTechnician: input.assignedTechnician,
    expectedCompletionAt: input.expectedCompletionAt,
    status: "received",
    approval: { approvedBy: "", at: null, note: "" },
    parts: [],
    partsCost: 0,
    partsCharged: 0,
    labourCharge: input.labourCharge,
    taxRate: input.taxRate,
    invoiceId: null,
    warrantyUntil: null,
    notes: input.notes,
    deliveredAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: input.userId,
  };
  await repairJobs.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "repair.create",
    targetType: "repair_job",
    targetId: doc._id,
    meta: { jobNumber: doc.jobNumber, itemName: doc.itemName },
  });

  return doc;
}

/**
 * Adds a spare part to the job: the part leaves stock at its real cost and the
 * cost is expensed immediately. What the customer is charged is stored
 * separately so repair profitability is visible.
 */
export async function addRepairPart(input: {
  businessId: string;
  jobId: string;
  productId: string;
  qty: number;
  chargedAmount: number;
  userId: string;
  userRole: UserRole;
}): Promise<RepairJobDoc> {
  if (input.qty <= 0) throw new Error("Enter a quantity greater than zero.");

  return withTransaction(async (session) => {
    const { products, repairJobs } = await collections();
    const job = await repairJobs.findOne(
      { _id: input.jobId, businessId: input.businessId },
      { session },
    );
    if (!job) throw new Error("Repair job not found.");
    if (job.status === "delivered" || job.status === "cancelled") {
      throw new Error("This job is closed.");
    }

    const product = await products.findOne(
      { _id: input.productId, businessId: input.businessId },
      { session },
    );
    if (!product) throw new Error("Part not found in this business.");

    const cost = await moveStock(
      {
        businessId: input.businessId,
        productId: product._id,
        type: "repair_part",
        qty: -input.qty,
        unitCost: product.avgCost,
        referenceType: "manual",
        referenceId: job._id,
        referenceNumber: job.jobNumber,
        note: `Repair part for ${job.jobNumber}`,
        createdBy: input.userId,
      },
      session,
    );

    if (cost > 0) {
      await postJournal(
        {
          businessId: input.businessId,
          date: new Date(),
          memo: `Repair part ${product.name} · ${job.jobNumber}`,
          sourceType: "expense",
          sourceId: job._id,
          lines: [
            { code: ACCOUNT.cogs, debit: cost },
            { code: ACCOUNT.inventory, credit: cost },
          ],
        },
        session,
      );
    }

    const part: RepairPart = {
      lineId: await newId(),
      productId: product._id,
      name: product.name,
      qty: input.qty,
      unitCost: Math.round(cost / input.qty),
      chargedAmount: input.chargedAmount,
    };

    await repairJobs.updateOne(
      { _id: job._id, businessId: input.businessId },
      {
        $push: { parts: part },
        $inc: { partsCost: cost, partsCharged: input.chargedAmount },
        $set: { updatedAt: new Date() },
      },
      { session },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "repair.part_add",
      targetType: "repair_job",
      targetId: job._id,
      meta: { productId: product._id, qty: input.qty, cost, charged: input.chargedAmount },
      session,
    });

    return {
      ...job,
      parts: [...job.parts, part],
      partsCost: job.partsCost + cost,
      partsCharged: job.partsCharged + input.chargedAmount,
    };
  });
}

export async function moveRepairStatus(input: {
  businessId: string;
  jobId: string;
  status: RepairStatus;
  note: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { repairJobs } = await collections();
  const job = await repairJobs.findOne({
    _id: input.jobId,
    businessId: input.businessId,
  });
  if (!job) throw new Error("Repair job not found.");
  if (!TRANSITIONS[job.status].includes(input.status)) {
    throw new Error(
      `A job cannot move from ${job.status.replace(/_/g, " ")} to ${input.status.replace(/_/g, " ")}.`,
    );
  }

  await repairJobs.updateOne(
    { _id: job._id, businessId: input.businessId },
    { $set: { status: input.status, updatedAt: new Date() } },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "repair.status",
    targetType: "repair_job",
    targetId: job._id,
    meta: { from: job.status, to: input.status, note: input.note },
  });
}

export async function approveRepair(input: {
  businessId: string;
  jobId: string;
  approvedBy: string;
  note: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { repairJobs } = await collections();
  const job = await repairJobs.findOne({
    _id: input.jobId,
    businessId: input.businessId,
  });
  if (!job) throw new Error("Repair job not found.");
  if (job.status !== "awaiting_approval") {
    throw new Error("Ask for approval before recording the customer's answer.");
  }

  const now = new Date();
  await repairJobs.updateOne(
    { _id: job._id, businessId: input.businessId },
    {
      $set: {
        status: "approved",
        approval: { approvedBy: input.approvedBy, at: now, note: input.note },
        updatedAt: now,
      },
    },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "repair.approve",
    targetType: "repair_job",
    targetId: job._id,
    meta: { approvedBy: input.approvedBy, note: input.note },
  });
}

/**
 * Invoices labour + charged parts as one service line. Parts stock and cost
 * were already posted when they were consumed, so this only bills revenue.
 */
export async function invoiceRepair(input: {
  businessId: string;
  jobId: string;
  userId: string;
  userRole: UserRole;
}): Promise<string> {
  const { repairJobs } = await collections();
  const job = await repairJobs.findOne({
    _id: input.jobId,
    businessId: input.businessId,
  });
  if (!job) throw new Error("Repair job not found.");
  if (job.invoiceId) throw new Error("This job was already invoiced.");
  if (!job.customerId) throw new Error("Link a customer before invoicing.");
  if (job.status !== "ready" && job.status !== "in_progress") {
    throw new Error("Finish the repair before invoicing.");
  }

  const amount = job.labourCharge + job.partsCharged;
  if (amount <= 0) throw new Error("Enter a labour charge or charge for the parts.");

  const sale = await createSale({
    businessId: input.businessId,
    userId: input.userId,
    userRole: input.userRole,
    customerId: job.customerId,
    rawLines: [
      {
        productId: "",
        name: `Repair: ${job.itemName} (${job.jobNumber})`,
        qty: 1,
        unitPrice: amount,
        taxRate: job.taxRate,
        discount: 0,
      },
    ],
    paymentMethod: "credit",
    paidAmount: 0,
    notes: `Repair job ${job.jobNumber}`,
  });

  await repairJobs.updateOne(
    { _id: job._id, businessId: input.businessId },
    { $set: { invoiceId: sale._id, status: "ready", updatedAt: new Date() } },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "repair.invoice",
    targetType: "repair_job",
    targetId: job._id,
    meta: { invoiceId: sale._id, invoiceNumber: sale.invoiceNumber, amount },
  });

  return sale._id;
}

export async function deliverRepair(input: {
  businessId: string;
  jobId: string;
  warrantyUntil: Date | null;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { repairJobs } = await collections();
  const job = await repairJobs.findOne({
    _id: input.jobId,
    businessId: input.businessId,
  });
  if (!job) throw new Error("Repair job not found.");
  if (job.status !== "ready") throw new Error("Only a ready job can be delivered.");

  const now = new Date();
  await repairJobs.updateOne(
    { _id: job._id, businessId: input.businessId },
    {
      $set: {
        status: "delivered",
        deliveredAt: now,
        warrantyUntil: input.warrantyUntil,
        updatedAt: now,
      },
    },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "repair.deliver",
    targetType: "repair_job",
    targetId: job._id,
    meta: { warrantyUntil: input.warrantyUntil },
  });
}
