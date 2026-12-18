import "server-only";

import { collections } from "@/lib/collections";
import type { DateRange } from "@/lib/dates";

export interface SalesRegisterRow {
  _id: string;
  date: Date;
  invoiceNumber: string;
  customerName: string;
  customerPan: string;
  invoiceType: string;
  taxable: number;
  exempt: number;
  zeroRated: number;
  total: number;
  vat: number;
  isAdjustment: boolean;
  creditNote: string;
}

export interface SalesRegister {
  rows: SalesRegisterRow[];
  totals: {
    taxable: number;
    exempt: number;
    zeroRated: number;
    total: number;
    vat: number;
  };
}

/**
 * Bikri Bivaran source: finalized sales invoices plus a negative credit-note
 * adjustment for each voided invoice. Every module that sells through
 * `createSale` lands here automatically.
 */
export async function getSalesRegister(
  businessId: string,
  range: DateRange,
): Promise<SalesRegister> {
  const { sales } = await collections();
  const docs = await sales
    .find({ businessId, date: { $gte: range.from, $lte: range.to } })
    .sort({ date: 1, createdAt: 1 })
    .toArray();

  const rows: SalesRegisterRow[] = [];
  for (const doc of docs) {
    const exempt = doc.exemptAmount ?? 0;
    const zeroRated = doc.zeroRatedAmount ?? 0;
    const taxable = Math.max(0, doc.subtotal - exempt - zeroRated);
    const base: SalesRegisterRow = {
      _id: doc._id,
      date: doc.date,
      invoiceNumber: doc.invoiceNumber,
      customerName: doc.customerName,
      customerPan: doc.customerPan ?? "",
      invoiceType: doc.invoiceType ?? "pan_bill",
      taxable,
      exempt,
      zeroRated,
      total: doc.total,
      vat: doc.taxAmount,
      isAdjustment: false,
      creditNote: "",
    };
    rows.push(base);

    if (doc.status === "void") {
      rows.push({
        ...base,
        invoiceNumber: doc.creditNoteNumber ?? `CN-${doc.invoiceNumber}`,
        taxable: -taxable,
        exempt: -exempt,
        zeroRated: -zeroRated,
        total: -doc.total,
        vat: -doc.taxAmount,
        isAdjustment: true,
        creditNote: doc.creditNoteNumber ?? "",
      });
    }
  }

  const totals = rows.reduce(
    (sum, row) => ({
      taxable: sum.taxable + row.taxable,
      exempt: sum.exempt + row.exempt,
      zeroRated: sum.zeroRated + row.zeroRated,
      total: sum.total + row.total,
      vat: sum.vat + row.vat,
    }),
    { taxable: 0, exempt: 0, zeroRated: 0, total: 0, vat: 0 },
  );

  return { rows, totals };
}
