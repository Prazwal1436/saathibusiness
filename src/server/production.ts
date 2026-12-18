import "server-only";

import { collections, newId } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import type {
  BillOfMaterialsDoc,
  BomComponent,
  UserRole,
  WorkOrderDoc,
  WorkOrderMaterial,
} from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { moveStock } from "@/server/inventory";
import { nextWorkOrderNumber } from "@/server/sequences";

const DEFAULT_STAGES = ["Preparation", "Production", "Quality check"];

export interface CreateBomInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  productId: string;
  outputQty: number;
  components: { productId: string; qty: number }[];
  labourCost: number;
  overheadCost: number;
  notes: string;
}

/** A bill of materials: what one production run needs to make the product. */
export async function createBom(input: CreateBomInput): Promise<BillOfMaterialsDoc> {
  const { boms, products } = await collections();
  const product = await products.findOne({
    _id: input.productId,
    businessId: input.businessId,
  });
  if (!product) throw new Error("Finished product not found in this business.");
  if (input.outputQty <= 0) throw new Error("Output quantity must be greater than zero.");

  const requested = input.components.filter(
    (component) => component.productId && component.qty > 0,
  );
  if (requested.length === 0) {
    throw new Error("Add at least one raw material or component.");
  }

  const docs = await products
    .find({
      _id: { $in: [...new Set(requested.map((component) => component.productId))] },
      businessId: input.businessId,
    })
    .toArray();
  const byId = new Map(docs.map((doc) => [doc._id, doc]));

  const components: BomComponent[] = requested.map((component) => {
    const doc = byId.get(component.productId);
    if (!doc) throw new Error("A selected component no longer exists.");
    return {
      productId: doc._id,
      name: doc.name,
      qty: component.qty,
      unit: doc.unit,
      unitCost: doc.avgCost || doc.purchasePrice,
    };
  });

  const now = new Date();
  const doc: BillOfMaterialsDoc = {
    _id: await newId(),
    businessId: input.businessId,
    productId: product._id,
    productName: product.name,
    outputQty: input.outputQty,
    components,
    labourCost: Math.max(0, Math.round(input.labourCost)),
    overheadCost: Math.max(0, Math.round(input.overheadCost)),
    notes: input.notes,
    status: "active",
    createdAt: now,
    updatedAt: now,
  };
  await boms.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "bom.create",
    targetType: "bom",
    targetId: doc._id,
    meta: { productId: product._id, components: components.length },
  });

  return doc;
}

export interface CreateWorkOrderInput {
  businessId: string;
  bomId: string;
  qtyPlanned: number;
  assignedTo: string;
  orderId: string | null;
  notes: string;
  userId: string;
  userRole: UserRole;
}

export async function createWorkOrder(
  input: CreateWorkOrderInput,
): Promise<WorkOrderDoc> {
  const { boms, orders, workOrders } = await collections();
  const bom = await boms.findOne({
    _id: input.bomId,
    businessId: input.businessId,
    status: "active",
  });
  if (!bom) throw new Error("Bill of materials not found.");
  if (input.qtyPlanned <= 0) throw new Error("Planned quantity must be greater than zero.");

  let orderNumber = "";
  if (input.orderId) {
    const order = await orders.findOne({
      _id: input.orderId,
      businessId: input.businessId,
    });
    if (!order) throw new Error("Order not found.");
    orderNumber = order.orderNumber;
  }

  const ratio = input.qtyPlanned / bom.outputQty;
  const materials: WorkOrderMaterial[] = bom.components.map((component) => ({
    productId: component.productId,
    name: component.name,
    qtyPlanned: Math.round(component.qty * ratio * 1000) / 1000,
    qtyUsed: 0,
    unitCost: component.unitCost,
    cost: 0,
  }));

  const now = new Date();
  const doc: WorkOrderDoc = {
    _id: await newId(),
    businessId: input.businessId,
    workOrderNumber: await nextWorkOrderNumber(input.businessId),
    orderId: input.orderId,
    orderNumber,
    bomId: bom._id,
    productId: bom.productId,
    productName: bom.productName,
    qtyPlanned: input.qtyPlanned,
    qtyProduced: 0,
    status: "planned",
    assignedTo: input.assignedTo,
    materials,
    labourCost: Math.round(bom.labourCost * ratio),
    overheadCost: Math.round(bom.overheadCost * ratio),
    wastageQty: 0,
    wastageValue: 0,
    materialCost: 0,
    totalCost: 0,
    unitCost: 0,
    stages: DEFAULT_STAGES.map((name) => ({
      name,
      status: "pending",
      at: null,
      note: "",
    })),
    qualityResult: "pending",
    qualityNote: "",
    notes: input.notes,
    startedAt: null,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: input.userId,
  };
  await workOrders.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "work_order.create",
    targetType: "work_order",
    targetId: doc._id,
    meta: {
      workOrderNumber: doc.workOrderNumber,
      productId: doc.productId,
      qtyPlanned: doc.qtyPlanned,
      orderId: input.orderId,
    },
  });

  return doc;
}

/**
 * Consumes the planned materials from stock at their actual average cost, so
 * the cost of the finished goods comes from the ledger, not from guesses.
 */
export async function startWorkOrder(input: {
  businessId: string;
  workOrderId: string;
  userId: string;
  userRole: UserRole;
}): Promise<WorkOrderDoc> {
  return withTransaction(async (session) => {
    const { workOrders } = await collections();
    const workOrder = await workOrders.findOne(
      { _id: input.workOrderId, businessId: input.businessId },
      { session },
    );
    if (!workOrder) throw new Error("Work order not found.");
    if (workOrder.status !== "planned") {
      throw new Error("Only a planned work order can be started.");
    }

    const materials: WorkOrderMaterial[] = [];
    let materialCost = 0;
    for (const material of workOrder.materials) {
      const cost = await moveStock(
        {
          businessId: input.businessId,
          productId: material.productId,
          type: "production_consumption",
          qty: -material.qtyPlanned,
          unitCost: material.unitCost,
          referenceType: "production",
          referenceId: workOrder._id,
          referenceNumber: workOrder.workOrderNumber,
          note: `Consumed for ${workOrder.workOrderNumber}`,
          createdBy: input.userId,
        },
        session,
      );
      materialCost += cost;
      materials.push({
        ...material,
        qtyUsed: material.qtyPlanned,
        unitCost:
          material.qtyPlanned > 0
            ? Math.round(cost / material.qtyPlanned)
            : material.unitCost,
        cost,
      });
    }

    const now = new Date();
    const stages = workOrder.stages.map((stage, index) =>
      index === 0 ? { ...stage, status: "done" as const, at: now } : stage,
    );

    await workOrders.updateOne(
      { _id: workOrder._id, businessId: input.businessId },
      {
        $set: {
          status: "in_progress",
          materials,
          materialCost,
          startedAt: now,
          stages,
          updatedAt: now,
        },
      },
      { session },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "work_order.start",
      targetType: "work_order",
      targetId: workOrder._id,
      meta: { materialCost },
      session,
    });

    return {
      ...workOrder,
      status: "in_progress",
      materials,
      materialCost,
      startedAt: now,
      stages,
    };
  });
}

export async function recordWorkOrderQuality(input: {
  businessId: string;
  workOrderId: string;
  passed: boolean;
  note: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { workOrders } = await collections();
  const workOrder = await workOrders.findOne({
    _id: input.workOrderId,
    businessId: input.businessId,
  });
  if (!workOrder) throw new Error("Work order not found.");
  if (workOrder.status !== "in_progress" && workOrder.status !== "quality_check") {
    throw new Error("Quality can only be checked on an active work order.");
  }

  const now = new Date();
  await workOrders.updateOne(
    { _id: workOrder._id, businessId: input.businessId },
    {
      $set: {
        status: input.passed ? "quality_check" : "in_progress",
        qualityResult: input.passed ? "passed" : "failed",
        qualityNote: input.note,
        stages: workOrder.stages.map((stage, index) =>
          input.passed && index === workOrder.stages.length - 1
            ? { ...stage, status: "done" as const, at: now, note: input.note }
            : stage,
        ),
        updatedAt: now,
      },
    },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: input.passed ? "work_order.quality_pass" : "work_order.quality_fail",
    targetType: "work_order",
    targetId: workOrder._id,
    meta: { note: input.note },
  });
}

/**
 * Books the finished goods into inventory at their full cost. The journal
 * moves raw material value into finished goods and records labour/overhead as
 * liabilities, so production cost is visible without inventing cash.
 */
export async function completeWorkOrder(input: {
  businessId: string;
  workOrderId: string;
  qtyProduced: number;
  wastageQty: number;
  labourCost?: number;
  overheadCost?: number;
  userId: string;
  userRole: UserRole;
}): Promise<WorkOrderDoc> {
  return withTransaction(async (session) => {
    const { workOrders } = await collections();
    const workOrder = await workOrders.findOne(
      { _id: input.workOrderId, businessId: input.businessId },
      { session },
    );
    if (!workOrder) throw new Error("Work order not found.");
    if (workOrder.status !== "in_progress" && workOrder.status !== "quality_check") {
      throw new Error("Start the work order before completing it.");
    }
    if (input.qtyProduced <= 0) {
      throw new Error("Produced quantity must be greater than zero.");
    }
    if (workOrder.qualityResult === "failed") {
      throw new Error("Fix the quality failure before completing.");
    }

    const labourCost = Math.max(
      0,
      Math.round(input.labourCost ?? workOrder.labourCost),
    );
    const overheadCost = Math.max(
      0,
      Math.round(input.overheadCost ?? workOrder.overheadCost),
    );
    const totalCost = workOrder.materialCost + labourCost + overheadCost;
    const unitCost = Math.round(totalCost / input.qtyProduced);
    const totalUsed = workOrder.materials.reduce(
      (sum, material) => sum + material.qtyUsed,
      0,
    );
    const wastageValue =
      totalUsed > 0
        ? Math.round(
            (workOrder.materialCost * input.wastageQty) /
              (totalUsed + input.wastageQty),
          )
        : 0;

    await moveStock(
      {
        businessId: input.businessId,
        productId: workOrder.productId,
        type: "production_output",
        qty: input.qtyProduced,
        unitCost,
        referenceType: "production",
        referenceId: workOrder._id,
        referenceNumber: workOrder.workOrderNumber,
        note: `Produced by ${workOrder.workOrderNumber}`,
        createdBy: input.userId,
      },
      session,
    );

    await ensureChartOfAccounts(input.businessId, session);
    await postJournal(
      {
        businessId: input.businessId,
        date: new Date(),
        memo: `Production ${workOrder.workOrderNumber}: ${workOrder.productName}`,
        sourceType: "production",
        sourceId: workOrder._id,
        lines: [
          { code: ACCOUNT.inventory, debit: totalCost },
          ...(workOrder.materialCost > 0
            ? [{ code: ACCOUNT.inventory, credit: workOrder.materialCost }]
            : []),
          ...(labourCost > 0 ? [{ code: ACCOUNT.staffPayable, credit: labourCost }] : []),
          ...(overheadCost > 0 ? [{ code: ACCOUNT.payable, credit: overheadCost }] : []),
        ],
      },
      session,
    );

    const now = new Date();
    const updated: Partial<WorkOrderDoc> = {
      status: "completed",
      qtyProduced: input.qtyProduced,
      wastageQty: input.wastageQty,
      wastageValue,
      labourCost,
      overheadCost,
      totalCost,
      unitCost,
      completedAt: now,
      updatedAt: now,
      stages: workOrder.stages.map((stage) => ({
        ...stage,
        status: "done" as const,
        at: stage.at ?? now,
      })),
    };

    await workOrders.updateOne(
      { _id: workOrder._id, businessId: input.businessId },
      { $set: updated },
      { session },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "work_order.complete",
      targetType: "work_order",
      targetId: workOrder._id,
      meta: {
        qtyProduced: input.qtyProduced,
        totalCost,
        unitCost,
        wastageValue,
      },
      session,
    });

    return { ...workOrder, ...updated } as WorkOrderDoc;
  });
}

export async function cancelWorkOrder(input: {
  businessId: string;
  workOrderId: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { workOrders } = await collections();
  const workOrder = await workOrders.findOne({
    _id: input.workOrderId,
    businessId: input.businessId,
  });
  if (!workOrder) throw new Error("Work order not found.");
  if (workOrder.status !== "planned") {
    throw new Error("Only a planned work order can be cancelled.");
  }

  await workOrders.updateOne(
    { _id: workOrder._id, businessId: input.businessId },
    { $set: { status: "cancelled", updatedAt: new Date() } },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "work_order.cancel",
    targetType: "work_order",
    targetId: workOrder._id,
  });
}
