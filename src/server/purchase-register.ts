import "server-only";

import { collections } from "@/lib/collections";
import type { DateRange } from "@/lib/dates";

export interface PurchaseRegisterRow {
  _id: string;
  date: Date;
  invoiceDate: Date;
  supplierName: string;
  supplierPan: string;
  invoiceNumber: string;
  taxable: number;
  exempt: number;
  total: number;
  vat: number;
  eligible: boolean;
  goodsType: string;
  capitalGoods: boolean;
  isReturn: boolean;
  tds: number;
  tdsPosted: boolean;
}

export interface PurchaseRegister {
  rows: PurchaseRegisterRow[];
  totals: {
    taxable: number;
    exempt: number;
    total: number;
    vat: number;
    eligibleVat: number;
    tds: number;
  };
}

/**
 * Kharid Bivaran source: recorded purchase invoices and authorized return
 * documents for a period. Returns are shown as negative adjustments, never
 * as fresh purchases.
 */
export async function getPurchaseRegister(
  businessId: string,
  range: DateRange,
): Promise<PurchaseRegister> {
  const { purchases } = await collections();
  const docs = await purchases
    .find({ businessId, date: { $gte: range.from, $lte: range.to } })
    .sort({ date: 1, createdAt: 1 })
    .toArray();

  const rows: PurchaseRegisterRow[] = docs.map((doc) => {
    const sign = doc.kind === "return" ? -1 : 1;
    const exempt = doc.exemptAmount ?? 0;
    const taxable = doc.taxableAmount ?? Math.max(0, doc.subtotal - exempt);
    return {
      _id: doc._id,
      date: doc.date,
      invoiceDate: doc.supplierInvoiceDate ?? doc.date,
      supplierName: doc.supplierName,
      supplierPan: doc.supplierPan ?? "",
      invoiceNumber: doc.invoiceNumber,
      taxable: sign * taxable,
      exempt: sign * exempt,
      total: sign * doc.total,
      vat: sign * doc.taxAmount,
      eligible: doc.inputVatEligible !== false,
      goodsType: doc.goodsType ?? "domestic",
      capitalGoods: doc.capitalGoods ?? false,
      isReturn: doc.kind === "return",
      tds: doc.tdsAmount ?? 0,
      tdsPosted: Boolean(doc.tdsPostedAt),
    };
  });

  const totals = rows.reduce(
    (sum, row) => ({
      taxable: sum.taxable + row.taxable,
      exempt: sum.exempt + row.exempt,
      total: sum.total + row.total,
      vat: sum.vat + row.vat,
      eligibleVat: sum.eligibleVat + (row.eligible ? row.vat : 0),
      tds: sum.tds + row.tds,
    }),
    { taxable: 0, exempt: 0, total: 0, vat: 0, eligibleVat: 0, tds: 0 },
  );

  return { rows, totals };
}
