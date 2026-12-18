import "server-only";

import type { ClientSession } from "mongodb";
import { collections } from "@/lib/collections";
import { percentOf, toPaisa } from "@/lib/money";
import type { DocumentLine } from "@/lib/types";

export interface RawLine {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  taxRate: number;
  discount: number;
}

/** Reads the repeated line inputs rendered by the line editor. */
export function parseLineForm(formData: FormData): RawLine[] {
  const productIds = formData.getAll("lineProductId").map(String);
  const names = formData.getAll("lineName").map(String);
  const qtys = formData.getAll("lineQty").map(String);
  const prices = formData.getAll("linePrice").map(String);
  const taxes = formData.getAll("lineTaxRate").map(String);
  const discounts = formData.getAll("lineDiscount").map(String);

  const lines: RawLine[] = [];
  for (let index = 0; index < productIds.length; index += 1) {
    const productId = productIds[index]?.trim() ?? "";
    const name = names[index]?.trim() ?? "";
    if (!productId && !name) continue;

    const qty = Number(qtys[index] ?? 0);
    if (!Number.isFinite(qty) || qty <= 0) continue;

    lines.push({
      productId,
      name,
      qty,
      unitPrice: toPaisa(prices[index] ?? 0),
      taxRate: Math.max(0, Math.min(100, Number(taxes[index] ?? 0) || 0)),
      discount: Math.max(0, toPaisa(discounts[index] ?? 0)),
    });
  }
  return lines;
}

export interface BuiltLines {
  lines: DocumentLine[];
  subtotal: number;
  taxAmount: number;
  total: number;
}

/**
 * Validates line inputs against the tenant's catalogue and computes
 * price-exclusive tax. Lines without a product are services (no stock).
 */
export async function buildLines(
  businessId: string,
  raw: RawLine[],
  session?: ClientSession,
): Promise<BuiltLines> {
  if (raw.length === 0) throw new Error("Add at least one item.");

  const { products } = await collections();
  const ids = [...new Set(raw.map((line) => line.productId).filter(Boolean))];
  const productDocs = ids.length
    ? await products.find({ _id: { $in: ids }, businessId }, { session }).toArray()
    : [];
  const productById = new Map(productDocs.map((product) => [product._id, product]));

  const lines: DocumentLine[] = raw.map((line) => {
    const product = line.productId ? productById.get(line.productId) : null;
    if (line.productId && !product) {
      throw new Error("One of the selected products no longer exists.");
    }
    if (line.unitPrice < 0) throw new Error("Price cannot be negative.");
    if (line.discount > line.qty * line.unitPrice) {
      throw new Error("A line discount cannot be larger than the line amount.");
    }

    const name = product?.name ?? line.name ?? "Service";
    const amount = line.qty * line.unitPrice - line.discount;
    const taxAmount = percentOf(amount, line.taxRate);

    return {
      productId: product?._id ?? "",
      name,
      qty: line.qty,
      unitPrice: line.unitPrice,
      taxRate: line.taxRate,
      taxClassification: product?.taxClassification ?? "",
      discount: line.discount,
      amount,
      taxAmount,
      total: amount + taxAmount,
    };
  });

  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
  const taxAmount = lines.reduce((sum, line) => sum + line.taxAmount, 0);
  return { lines, subtotal, taxAmount, total: subtotal + taxAmount };
}

/** Ensures all stock-backed lines have enough on-hand quantity. */
export async function assertStockAvailable(
  businessId: string,
  lines: DocumentLine[],
  session?: ClientSession,
): Promise<void> {
  const { products, stockBalances } = await collections();
  const needed = new Map<string, number>();
  for (const line of lines) {
    if (!line.productId) continue;
    needed.set(line.productId, (needed.get(line.productId) ?? 0) + line.qty);
  }
  if (needed.size === 0) return;

  const [docs, reservedRows] = await Promise.all([
    products
      .find({ _id: { $in: [...needed.keys()] }, businessId }, { session })
      .toArray(),
    stockBalances
      .aggregate<{ _id: string; reserved: number }>(
        [
          { $match: { businessId, productId: { $in: [...needed.keys()] } } },
          { $group: { _id: "$productId", reserved: { $sum: "$reservedQty" } } },
        ],
        { session },
      )
      .toArray(),
  ]);
  const byId = new Map(docs.map((product) => [product._id, product]));
  const reservedById = new Map(
    reservedRows.map((row) => [row._id, row.reserved]),
  );

  for (const [productId, qty] of needed) {
    const product = byId.get(productId);
    if (!product) throw new Error("One of the selected products no longer exists.");
    const reserved = reservedById.get(product._id) ?? 0;
    const available = product.stockQty - reserved;
    if (available < qty) {
      throw new Error(
        `Not enough available stock for “${product.name}”. Available: ${available}${reserved > 0 ? ` (${reserved} reserved)` : ""}, needed: ${qty}.`,
      );
    }
  }
}
