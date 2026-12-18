import "server-only";

import type { ClientSession } from "mongodb";
import { collections, newId } from "@/lib/collections";
import type {
  ProductDoc,
  StockMovementDoc,
  StockMovementType,
} from "@/lib/types";
import { nextSequence } from "@/server/sequences";

export interface StockMovementInput {
  businessId: string;
  /** Location for the movement. Defaults to the business's main branch. */
  branchId?: string | null;
  productId: string;
  type: StockMovementType;
  /** Positive = stock in, negative = stock out. */
  qty: number;
  unitCost: number;
  referenceType: StockMovementDoc["referenceType"];
  referenceId: string | null;
  referenceNumber?: string;
  batchNo?: string;
  serialNumbers?: string[];
  expiryDate?: Date | null;
  note?: string;
  createdBy: string;
}

function balanceId(businessId: string, branchId: string, productId: string) {
  return `${businessId}:${branchId}:${productId}`;
}

async function insertMovement(
  doc: Omit<StockMovementDoc, "_id" | "createdAt">,
  session?: ClientSession,
): Promise<void> {
  const { stockMovements } = await collections();
  await stockMovements.insertOne(
    { ...doc, _id: await newId(), createdAt: new Date() },
    { session },
  );
}

async function resolveBranchId(
  businessId: string,
  branchId: string | null | undefined,
  session?: ClientSession,
): Promise<string | null> {
  const { branches } = await collections();
  if (branchId) {
    const branch = await branches.findOne(
      { _id: branchId, businessId, status: "active" },
      { session },
    );
    if (!branch) throw new Error("Branch not found in this business.");
    return branch._id;
  }
  const main = await branches.findOne({ businessId, isMain: true }, { session });
  return main?._id ?? null;
}

/**
 * Creates the location row on first use. The main branch starts from the
 * product total (legacy stock is assumed to sit there); other branches start
 * empty. Existing rows are never overwritten.
 */
export async function ensureBranchBalance(
  businessId: string,
  branchId: string,
  product: ProductDoc,
  session?: ClientSession,
): Promise<void> {
  const { stockBalances } = await collections();
  const main = await resolveBranchId(businessId, null, session);
  const initialQty = branchId === main ? product.stockQty : 0;

  await stockBalances.updateOne(
    { businessId, branchId, productId: product._id },
    {
      $setOnInsert: {
        _id: balanceId(businessId, branchId, product._id),
        businessId,
        branchId,
        productId: product._id,
        productName: product.name,
        qty: initialQty,
        reservedQty: 0,
        avgCost: product.avgCost,
        updatedAt: new Date(),
      },
    },
    { upsert: true, session },
  );
}

async function findProduct(
  businessId: string,
  productId: string,
  session?: ClientSession,
): Promise<ProductDoc> {
  const { products } = await collections();
  const product = await products.findOne(
    { _id: productId, businessId },
    { session },
  );
  if (!product) throw new Error("Product not found in this business.");
  return product;
}

/**
 * Applies one signed stock movement and keeps the product's on-hand quantity
 * and weighted-average cost in sync. Outgoing stock is costed at the average
 * cost at the time of the movement. The returned cost is the COGS for an
 * outgoing movement. Location balances are updated by transfer, count and
 * reservation operations so the product total stays the sales ledger.
 */
export async function moveStock(
  input: StockMovementInput,
  session?: ClientSession,
): Promise<number> {
  const { products } = await collections();
  const product = await findProduct(input.businessId, input.productId, session);
  if (!Number.isFinite(input.qty) || input.qty === 0) {
    throw new Error("Enter a quantity other than zero.");
  }

  let cogs = 0;
  const now = new Date();
  /** Cost recorded on the movement ledger (outgoing stock uses average cost). */
  let recordedUnitCost = input.unitCost;

  if (input.qty < 0) {
    const outQty = -input.qty;
    const updated = await products.findOneAndUpdate(
      {
        _id: input.productId,
        businessId: input.businessId,
        stockQty: { $gte: outQty },
      },
      { $inc: { stockQty: -outQty }, $set: { updatedAt: now } },
      { returnDocument: "after", session },
    );
    if (!updated) {
      throw new Error(
        `Not enough stock for “${product.name}”. Available: ${product.stockQty}, needed: ${outQty}.`,
      );
    }
    cogs = outQty * product.avgCost;
    recordedUnitCost = product.avgCost;
  } else {
    const newQty = product.stockQty + input.qty;
    const avgCost =
      newQty > 0
        ? Math.round(
            (product.stockQty * product.avgCost + input.qty * input.unitCost) / newQty,
          )
        : input.unitCost;
    await products.updateOne(
      { _id: input.productId, businessId: input.businessId },
      { $inc: { stockQty: input.qty }, $set: { avgCost, updatedAt: now } },
      { session },
    );
  }

  await insertMovement(
    {
      businessId: input.businessId,
      branchId: input.branchId ?? null,
      productId: input.productId,
      productName: product.name,
      type: input.type,
      qty: input.qty,
      unitCost: recordedUnitCost,
      batchNo: input.batchNo ?? "",
      serialNumbers: input.serialNumbers ?? [],
      expiryDate: input.expiryDate ?? null,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      referenceNumber: input.referenceNumber ?? "",
      note: input.note ?? "",
      createdBy: input.createdBy,
    },
    session,
  );

  return Math.round(cogs);
}

export interface TransferInput {
  businessId: string;
  fromBranchId: string;
  toBranchId: string;
  productId: string;
  qty: number;
  note?: string;
  createdBy: string;
}

/**
 * Moves stock between two locations without changing the business total.
 * The source decrement is guarded, so concurrent transfers cannot take the
 * same stock twice.
 */
export async function transferStock(
  input: TransferInput,
  session?: ClientSession,
): Promise<void> {
  if (input.fromBranchId === input.toBranchId) {
    throw new Error("Choose two different locations.");
  }
  if (!Number.isFinite(input.qty) || input.qty <= 0) {
    throw new Error("Enter a quantity greater than zero.");
  }

  const product = await findProduct(input.businessId, input.productId, session);
  await ensureBranchBalance(input.businessId, input.fromBranchId, product, session);
  await ensureBranchBalance(input.businessId, input.toBranchId, product, session);

  const { stockBalances } = await collections();
  const now = new Date();
  const source = await stockBalances.findOneAndUpdate(
    {
      businessId: input.businessId,
      branchId: input.fromBranchId,
      productId: input.productId,
      $expr: {
        $gte: [{ $subtract: ["$qty", "$reservedQty"] }, input.qty],
      },
    },
    { $inc: { qty: -input.qty }, $set: { updatedAt: now } },
    { session },
  );
  if (!source) {
    throw new Error(
      `Not enough available stock for “${product.name}” at the source location.`,
    );
  }

  await stockBalances.updateOne(
    {
      businessId: input.businessId,
      branchId: input.toBranchId,
      productId: input.productId,
    },
    {
      $inc: { qty: input.qty },
      $set: { productName: product.name, updatedAt: now },
    },
    { session },
  );

  const year = now.getFullYear();
  const value = await nextSequence(input.businessId, `transfer:${year}`, session);
  const referenceNumber = `TRF-${year}-${String(value).padStart(4, "0")}`;
  const transferId = await newId();

  const common = {
    businessId: input.businessId,
    productId: input.productId,
    productName: product.name,
    unitCost: product.avgCost,
    referenceType: "transfer" as const,
    referenceId: transferId,
    referenceNumber,
    note: input.note ?? "",
    createdBy: input.createdBy,
  };

  await insertMovement(
    { ...common, branchId: input.fromBranchId, type: "transfer_out", qty: -input.qty },
    session,
  );
  await insertMovement(
    { ...common, branchId: input.toBranchId, type: "transfer_in", qty: input.qty },
    session,
  );
}

export interface ReservationInput {
  businessId: string;
  branchId?: string | null;
  productId: string;
  qty: number;
  referenceType: StockMovementDoc["referenceType"];
  referenceId: string | null;
  referenceNumber?: string;
  note?: string;
  createdBy: string;
}

/**
 * Holds stock for an order without changing the physical quantity. Available
 * stock (qty - reserved) is guarded atomically, so two checkouts cannot both
 * reserve the last unit.
 */
export async function reserveStock(
  input: ReservationInput,
  session?: ClientSession,
): Promise<void> {
  if (!Number.isFinite(input.qty) || input.qty <= 0) {
    throw new Error("Enter a quantity greater than zero.");
  }
  const product = await findProduct(input.businessId, input.productId, session);
  const branchId = await resolveBranchId(input.businessId, input.branchId, session);
  if (!branchId) throw new Error("This business has no branch yet.");
  await ensureBranchBalance(input.businessId, branchId, product, session);

  const { stockBalances } = await collections();
  const now = new Date();
  const result = await stockBalances.findOneAndUpdate(
    {
      businessId: input.businessId,
      branchId,
      productId: input.productId,
      $expr: {
        $gte: [{ $subtract: ["$qty", "$reservedQty"] }, input.qty],
      },
    },
    { $inc: { reservedQty: input.qty }, $set: { updatedAt: now } },
    { session },
  );
  if (!result) {
    throw new Error(
      `Not enough available stock for “${product.name}”. Other orders already reserved it.`,
    );
  }

  await insertMovement(
    {
      businessId: input.businessId,
      branchId,
      productId: input.productId,
      productName: product.name,
      type: "reservation",
      qty: 0,
      reservedQty: input.qty,
      unitCost: product.avgCost,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      referenceNumber: input.referenceNumber ?? "",
      note: input.note ?? "",
      createdBy: input.createdBy,
    },
    session,
  );
}

/** Releases a reservation. Never changes the physical quantity. */
export async function releaseReservation(
  input: ReservationInput,
  session?: ClientSession,
): Promise<void> {
  if (!Number.isFinite(input.qty) || input.qty <= 0) {
    throw new Error("Enter a quantity greater than zero.");
  }
  const product = await findProduct(input.businessId, input.productId, session);
  const branchId = await resolveBranchId(input.businessId, input.branchId, session);
  if (!branchId) throw new Error("This business has no branch yet.");

  const { stockBalances } = await collections();
  const now = new Date();
  const result = await stockBalances.findOneAndUpdate(
    {
      businessId: input.businessId,
      branchId,
      productId: input.productId,
      reservedQty: { $gte: input.qty },
    },
    { $inc: { reservedQty: -input.qty }, $set: { updatedAt: now } },
    { session },
  );
  if (!result) throw new Error("That reservation is no longer held.");

  await insertMovement(
    {
      businessId: input.businessId,
      branchId,
      productId: input.productId,
      productName: product.name,
      type: "reservation_release",
      qty: 0,
      reservedQty: -input.qty,
      unitCost: product.avgCost,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      referenceNumber: input.referenceNumber ?? "",
      note: input.note ?? "",
      createdBy: input.createdBy,
    },
    session,
  );
}
