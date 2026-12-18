import "server-only";

import { collections } from "@/lib/collections";
import type { DateRange } from "@/lib/dates";

export interface AnalyticsFilters {
  range: DateRange;
  branchId?: string | null;
  productId?: string | null;
}

export interface AnalyticsResult {
  salesTotal: number;
  salesCount: number;
  purchasesTotal: number;
  grossProfit: number;
  netProfit: number;
  receivables: number;
  payables: number;
  bestSellers: { name: string; qty: number; value: number }[];
  slowMoving: { name: string; stockQty: number; value: number }[];
  salesByMonth: { label: string; total: number }[];
  productionCost: number;
  projectInvoiced: number;
  projectCost: number;
  recurringRevenue: number;
  staffExpense: number;
  orderMargin: number;
}

/**
 * One analytics pass over the same documents the ledgers use. Nothing is
 * recalculated from a separate spreadsheet-like source.
 */
export async function getAnalytics(
  businessId: string,
  filters: AnalyticsFilters,
): Promise<AnalyticsResult> {
  const { range, branchId, productId } = filters;
  const {
    billingOccurrences,
    journals,
    orders,
    parties,
    payrollRuns,
    products,
    projects,
    purchases,
    sales,
    workOrders,
  } = await collections();

  const location = branchId ? { branchId } : {};
  const saleFilter: Record<string, unknown> = {
    businessId,
    status: "posted",
    date: { $gte: range.from, $lte: range.to },
    ...location,
  };
  if (productId) saleFilter["lines.productId"] = productId;

  const [
    saleDocs,
    purchaseDocs,
    partyDocs,
    productDocs,
    journalRows,
    workOrderDocs,
    projectDocs,
    payrollDocs,
    occurrenceDocs,
    orderDocs,
  ] = await Promise.all([
    sales.find(saleFilter).toArray(),
    purchases
      .find({ businessId, date: { $gte: range.from, $lte: range.to }, ...location })
      .toArray(),
    parties.find({ businessId }).toArray(),
    products.find({ businessId, status: "active" }).toArray(),
    journals
      .aggregate<{ _id: string; debit: number; credit: number }>([
        { $match: { businessId, date: { $gte: range.from, $lte: range.to } } },
        { $unwind: "$lines" },
        {
          $match: {
            "lines.accountCode": {
              $in: ["4000", "4100", "5000", "6000", "6100", "6200", "6400"],
            },
          },
        },
        {
          $group: {
            _id: "$lines.accountCode",
            debit: { $sum: "$lines.debit" },
            credit: { $sum: "$lines.credit" },
          },
        },
      ])
      .toArray(),
    workOrders
      .find({
        businessId,
        status: "completed",
        completedAt: { $gte: range.from, $lte: range.to },
      })
      .toArray(),
    projects.find({ businessId }).toArray(),
    payrollRuns
      .find({
        businessId,
        status: { $in: ["approved", "paid"] },
        period: {
          $gte: range.from.toISOString().slice(0, 7),
          $lte: range.to.toISOString().slice(0, 7),
        },
      })
      .toArray(),
    billingOccurrences
      .find({
        businessId,
        status: "invoiced",
        periodStart: { $gte: range.from, $lte: range.to },
      })
      .toArray(),
    orders
      .find({ businessId, createdAt: { $gte: range.from, $lte: range.to } })
      .toArray(),
  ]);

  const account = (code: string) =>
    journalRows.find((row) => row._id === code) ?? { debit: 0, credit: 0 };
  const income =
    account("4000").credit -
    account("4000").debit +
    (account("4100").credit - account("4100").debit);
  const cogs = account("5000").debit - account("5000").credit;
  const opex = ["6000", "6100", "6200", "6400"].reduce(
    (sum, code) => sum + account(code).debit - account(code).credit,
    0,
  );
  const grossProfit = income - cogs;
  const netProfit = grossProfit - opex;

  const salesTotal = saleDocs.reduce((sum, doc) => sum + doc.total, 0);
  const purchasesTotal = purchaseDocs.reduce(
    (sum, doc) => sum + (doc.kind === "return" ? -doc.total : doc.total),
    0,
  );
  const receivables = partyDocs
    .filter((party) => party.balance > 0)
    .reduce((sum, party) => sum + party.balance, 0);
  const payables = partyDocs
    .filter((party) => party.balance < 0)
    .reduce((sum, party) => sum - party.balance, 0);

  const sold = new Map<string, { name: string; qty: number; value: number }>();
  for (const sale of saleDocs) {
    for (const line of sale.lines) {
      if (productId && line.productId !== productId) continue;
      const key = line.productId || line.name;
      const row = sold.get(key) ?? { name: line.name, qty: 0, value: 0 };
      row.qty += line.qty;
      row.value += line.total;
      sold.set(key, row);
    }
  }
  const bestSellers = [...sold.values()]
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  const soldProductIds = new Set(
    saleDocs.flatMap((sale) => sale.lines.map((line) => line.productId)),
  );
  const slowMoving = productDocs
    .filter((product) => product.stockQty > 0 && !soldProductIds.has(product._id))
    .filter((product) => !productId || product._id === productId)
    .map((product) => ({
      name: product.name,
      stockQty: product.stockQty,
      value: product.stockQty * product.avgCost,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  const monthMap = new Map<string, number>();
  for (const sale of saleDocs) {
    const key = sale.date.toISOString().slice(0, 7);
    monthMap.set(key, (monthMap.get(key) ?? 0) + sale.total);
  }
  const salesByMonth = [...monthMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, total]) => ({ label, total }));

  const productionCost = workOrderDocs.reduce((sum, doc) => sum + doc.totalCost, 0);
  const projectInvoiced = projectDocs.reduce((sum, doc) => sum + doc.invoicedAmount, 0);
  const projectCost = projectDocs.reduce((sum, doc) => sum + doc.expenseTotal, 0);
  const recurringRevenue = occurrenceDocs.reduce((sum, doc) => sum + doc.total, 0);
  const staffExpense = payrollDocs.reduce((sum, doc) => sum + doc.totalGross, 0);
  const orderValue = orderDocs.reduce((sum, doc) => sum + doc.total, 0);
  const orderProduction = workOrderDocs
    .filter((doc) => doc.orderId)
    .reduce((sum, doc) => sum + doc.totalCost, 0);

  return {
    salesTotal,
    salesCount: saleDocs.length,
    purchasesTotal,
    grossProfit,
    netProfit,
    receivables,
    payables,
    bestSellers,
    slowMoving,
    salesByMonth,
    productionCost,
    projectInvoiced,
    projectCost,
    recurringRevenue,
    staffExpense,
    orderMargin: orderValue - orderProduction,
  };
}
