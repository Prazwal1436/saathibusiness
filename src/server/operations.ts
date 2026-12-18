import "server-only";

import { collections } from "@/lib/collections";
import { startOfMonth, startOfToday } from "@/lib/dates";
import type { DateRange } from "@/lib/dates";
import type { JournalDoc, PartyDoc, ProductDoc } from "@/lib/types";

export interface DashboardData {
  todaySales: number;
  todayCount: number;
  monthSales: number;
  monthCount: number;
  monthPurchases: number;
  monthExpenses: number;
  monthProfit: number;
  receivables: number;
  payables: number;
  cashBalance: number;
  bankBalance: number;
  walletBalance: number;
  inventoryValue: number;
  overdueReceivable: number;
  overdueOrderCount: number;
  ordersInProgress: number;
  lowStock: ProductDoc[];
  openOrders: number;
  pendingOccurrences: number;
  recentSales: { _id: string; invoiceNumber: string; customerName: string; total: number; date: Date }[];
  upcomingContracts: { _id: string; title: string; customerName: string; amount: number; nextBillingAt: Date }[];
  upcomingDeliveries: { _id: string; orderNumber: string; customerName: string; total: number; dueDate: Date | null }[];
}

interface SumRow {
  _id: null;
  total: number;
  count: number;
}

async function sumSales(
  businessId: string,
  from: Date,
): Promise<{ total: number; count: number }> {
  const { sales } = await collections();
  const [row] = await sales
    .aggregate<SumRow>([
      { $match: { businessId, status: "posted", date: { $gte: from } } },
      { $group: { _id: null, total: { $sum: "$total" }, count: { $sum: 1 } } },
    ])
    .toArray();
  return { total: row?.total ?? 0, count: row?.count ?? 0 };
}

export async function getDashboard(businessId: string): Promise<DashboardData> {
  const {
    parties,
    products,
    orders,
    serviceContracts,
    billingOccurrences,
    sales,
    purchases,
    journals,
  } = await collections();

  const todayStart = startOfToday();
  const monthStart = startOfMonth();

  const [
    today,
    month,
    partyRows,
    productRows,
    openOrders,
    pendingOccurrences,
    recentSaleRows,
    contractRows,
    accountRows,
    purchaseMonthRow,
    monthJournalRows,
    overdueSaleRow,
    ordersInProgress,
    deliveryRows,
    overdueOrderCount,
  ] = await Promise.all([
    sumSales(businessId, todayStart),
    sumSales(businessId, monthStart),
    parties.find({ businessId }).toArray(),
    products.find({ businessId, status: "active" }).toArray(),
    orders.countDocuments({
      businessId,
      status: { $nin: ["closed", "cancelled", "fulfilled"] },
    }),
    billingOccurrences.countDocuments({ businessId, status: "pending" }),
    sales
      .find({ businessId, status: "posted" })
      .sort({ date: -1 })
      .limit(5)
      .toArray(),
    serviceContracts
      .find({ businessId, status: "active" })
      .sort({ nextBillingAt: 1 })
      .limit(4)
      .toArray(),
    journals
      .aggregate<{ _id: string; debit: number; credit: number }>([
        { $match: { businessId } },
        { $unwind: "$lines" },
        {
          $group: {
            _id: "$lines.accountCode",
            debit: { $sum: "$lines.debit" },
            credit: { $sum: "$lines.credit" },
          },
        },
      ])
      .toArray(),
    purchases
      .aggregate<{ _id: null; total: number }>([
        { $match: { businessId, date: { $gte: monthStart } } },
        { $group: { _id: null, total: { $sum: "$total" } } },
      ])
      .toArray(),
    journals
      .aggregate<{ _id: string; debit: number; credit: number }>([
        { $match: { businessId, date: { $gte: monthStart } } },
        { $unwind: "$lines" },
        {
          $match: {
            "lines.accountCode": { $in: ["4000", "4100", "5000", "6000"] },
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
    sales
      .aggregate<{ _id: null; due: number }>([
        {
          $match: {
            businessId,
            status: "posted",
            date: { $lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
            $expr: { $lt: ["$paidAmount", "$total"] },
          },
        },
        {
          $group: {
            _id: null,
            due: { $sum: { $subtract: ["$total", "$paidAmount"] } },
          },
        },
      ])
      .toArray(),
    orders.countDocuments({ businessId, status: "in_progress" }),
    orders
      .find({
        businessId,
        dueDate: { $ne: null },
        status: { $nin: ["closed", "cancelled", "fulfilled"] },
      })
      .sort({ dueDate: 1 })
      .limit(5)
      .toArray(),
    orders.countDocuments({
      businessId,
      dueDate: { $lt: new Date() },
      status: { $nin: ["closed", "cancelled", "fulfilled"] },
    }),
  ]);

  const accountBalance = (code: string) => {
    const row = accountRows.find((entry) => entry._id === code);
    return row ? row.debit - row.credit : 0;
  };

  const monthAccount = (code: string) => {
    const row = monthJournalRows.find((entry) => entry._id === code);
    return row ?? { debit: 0, credit: 0 };
  };
  const income =
    monthAccount("4000").credit -
    monthAccount("4000").debit +
    (monthAccount("4100").credit - monthAccount("4100").debit);
  const cogs = monthAccount("5000").debit - monthAccount("5000").credit;
  const expenses = monthAccount("6000").debit - monthAccount("6000").credit;
  const monthProfit = income - cogs - expenses;
  const inventoryValue = productRows.reduce(
    (sum, product) => sum + product.stockQty * product.avgCost,
    0,
  );

  const receivables = partyRows
    .filter((party) => party.balance > 0)
    .reduce((sum, party) => sum + party.balance, 0);
  const payables = partyRows
    .filter((party) => party.balance < 0)
    .reduce((sum, party) => sum - party.balance, 0);
  const lowStock = productRows
    .filter((product) => product.stockQty <= product.reorderLevel)
    .sort((a, b) => a.stockQty - b.stockQty)
    .slice(0, 6);

  return {
    todaySales: today.total,
    todayCount: today.count,
    monthSales: month.total,
    monthCount: month.count,
    monthPurchases: purchaseMonthRow[0]?.total ?? 0,
    monthExpenses: expenses,
    monthProfit,
    receivables,
    payables,
    cashBalance: accountBalance("1000"),
    bankBalance: accountBalance("1010"),
    walletBalance: accountBalance("1020"),
    inventoryValue,
    overdueReceivable: overdueSaleRow[0]?.due ?? 0,
    overdueOrderCount,
    ordersInProgress,
    lowStock,
    openOrders,
    pendingOccurrences,
    recentSales: recentSaleRows.map((sale) => ({
      _id: sale._id,
      invoiceNumber: sale.invoiceNumber,
      customerName: sale.customerName,
      total: sale.total,
      date: sale.date,
    })),
    upcomingContracts: contractRows.map((contract) => ({
      _id: contract._id,
      title: contract.title,
      customerName: contract.customerName,
      amount: contract.amount,
      nextBillingAt: contract.nextBillingAt,
    })),
    upcomingDeliveries: deliveryRows.map((order) => ({
      _id: order._id,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      total: order.total,
      dueDate: order.dueDate,
    })),
  };
}

export interface TrialRow {
  code: string;
  name: string;
  type: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface TrialBalance {
  rows: TrialRow[];
  totalDebit: number;
  totalCredit: number;
}

export async function getTrialBalance(
  businessId: string,
  range?: DateRange,
): Promise<TrialBalance> {
  const { journals, accounts } = await collections();
  const match: Record<string, unknown> = { businessId };
  if (range) match.date = { $gte: range.from, $lte: range.to };

  const [totals, accountDocs] = await Promise.all([
    journals
      .aggregate<{ _id: string; debit: number; credit: number }>([
        { $match: match },
        { $unwind: "$lines" },
        {
          $group: {
            _id: "$lines.accountCode",
            debit: { $sum: "$lines.debit" },
            credit: { $sum: "$lines.credit" },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    accounts.find({ businessId }).toArray(),
  ]);

  const accountByCode = new Map(accountDocs.map((account) => [account.code, account]));
  const rows: TrialRow[] = totals.map((row) => {
    const account = accountByCode.get(row._id);
    return {
      code: row._id,
      name: account?.name ?? "Unknown account",
      type: account?.type ?? "asset",
      debit: row.debit,
      credit: row.credit,
      balance: row.debit - row.credit,
    };
  });

  return {
    rows,
    totalDebit: rows.reduce((sum, row) => sum + row.debit, 0),
    totalCredit: rows.reduce((sum, row) => sum + row.credit, 0),
  };
}

export interface VatSummary {
  taxableSales: number;
  outputVat: number;
  taxablePurchases: number;
  inputVat: number;
  /** VAT on purchases explicitly marked not claimable. */
  ineligibleInputVat: number;
  netPayable: number;
  salesCount: number;
  purchaseCount: number;
}

export async function getVatSummary(
  businessId: string,
  range: DateRange,
): Promise<VatSummary> {
  const { sales, purchases } = await collections();
  const [salesRow] = await sales
    .aggregate<{ _id: null; taxable: number; tax: number; count: number }>([
      {
        $match: {
          businessId,
          status: "posted",
          date: { $gte: range.from, $lte: range.to },
        },
      },
      {
        $group: {
          _id: null,
          taxable: { $sum: "$subtotal" },
          tax: { $sum: "$taxAmount" },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();
  const purchaseDocs = await purchases
    .find({ businessId, date: { $gte: range.from, $lte: range.to } })
    .toArray();
  let taxablePurchases = 0;
  let inputVat = 0;
  let ineligibleInputVat = 0;
  for (const doc of purchaseDocs) {
    const sign = doc.kind === "return" ? -1 : 1;
    taxablePurchases += sign * (doc.taxableAmount ?? doc.subtotal);
    const vat = sign * doc.taxAmount;
    if (doc.kind === "return" || doc.inputVatEligible !== false) {
      inputVat += vat;
    } else {
      ineligibleInputVat += vat;
    }
  }

  const outputVat = salesRow?.tax ?? 0;
  return {
    taxableSales: salesRow?.taxable ?? 0,
    outputVat,
    taxablePurchases,
    inputVat,
    ineligibleInputVat,
    netPayable: outputVat - inputVat,
    salesCount: salesRow?.count ?? 0,
    purchaseCount: purchaseDocs.length,
  };
}

export interface StockRow {
  product: ProductDoc;
  value: number;
  low: boolean;
}

export async function getStockRows(businessId: string): Promise<StockRow[]> {
  const { products } = await collections();
  const docs = await products
    .find({ businessId })
    .sort({ status: 1, name: 1 })
    .toArray();
  return docs.map((product) => ({
    product,
    value: product.stockQty * product.avgCost,
    low: product.status === "active" && product.stockQty <= product.reorderLevel,
  }));
}

export interface PartyBalanceRow {
  party: PartyDoc;
  receivable: number;
  payable: number;
}

export async function getPartyBalances(
  businessId: string,
): Promise<PartyBalanceRow[]> {
  const { parties } = await collections();
  const docs = await parties.find({ businessId }).sort({ name: 1 }).toArray();
  return docs.map((party) => ({
    party,
    receivable: party.balance > 0 ? party.balance : 0,
    payable: party.balance < 0 ? -party.balance : 0,
  }));
}

export async function getOpenInvoices(businessId: string, customerId?: string) {
  const { sales } = await collections();
  const filter: Record<string, unknown> = {
    businessId,
    status: "posted",
    $expr: { $lt: ["$paidAmount", "$total"] },
  };
  if (customerId) filter.customerId = customerId;
  return sales.find(filter).sort({ date: -1 }).limit(100).toArray();
}

export async function getRecentJournals(
  businessId: string,
  limit = 12,
): Promise<JournalDoc[]> {
  const { journals } = await collections();
  return journals.find({ businessId }).sort({ date: -1 }).limit(limit).toArray();
}

export interface StatementAccountRow {
  code: string;
  name: string;
  amount: number;
}

export interface ProfitAndLoss {
  income: StatementAccountRow[];
  expenses: StatementAccountRow[];
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
}

/** Income statement from posted journals (income minus expenses). */
export async function getProfitAndLoss(
  businessId: string,
  range?: DateRange,
): Promise<ProfitAndLoss> {
  const trial = await getTrialBalance(businessId, range);
  const income = trial.rows
    .filter((row) => row.type === "income")
    .map((row) => ({ code: row.code, name: row.name, amount: row.credit - row.debit }));
  const expenses = trial.rows
    .filter((row) => row.type === "expense")
    .map((row) => ({ code: row.code, name: row.name, amount: row.debit - row.credit }));

  const totalIncome = income.reduce((sum, row) => sum + row.amount, 0);
  const totalExpense = expenses.reduce((sum, row) => sum + row.amount, 0);
  return {
    income,
    expenses,
    totalIncome,
    totalExpense,
    netProfit: totalIncome - totalExpense,
  };
}

export interface BalanceSheet {
  assets: StatementAccountRow[];
  liabilities: StatementAccountRow[];
  equity: StatementAccountRow[];
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  difference: number;
}

/**
 * Assets, liabilities and equity as of now, with the unclosed profit added to
 * equity so the sheet should balance to zero difference.
 */
export async function getBalanceSheet(businessId: string): Promise<BalanceSheet> {
  const trial = await getTrialBalance(businessId);
  const assets = trial.rows
    .filter((row) => row.type === "asset")
    .map((row) => ({ code: row.code, name: row.name, amount: row.debit - row.credit }));
  const liabilities = trial.rows
    .filter((row) => row.type === "liability")
    .map((row) => ({ code: row.code, name: row.name, amount: row.credit - row.debit }));
  const equity = trial.rows
    .filter((row) => row.type === "equity")
    .map((row) => ({ code: row.code, name: row.name, amount: row.credit - row.debit }));
  const income = trial.rows
    .filter((row) => row.type === "income")
    .reduce((sum, row) => sum + row.credit - row.debit, 0);
  const expense = trial.rows
    .filter((row) => row.type === "expense")
    .reduce((sum, row) => sum + row.debit - row.credit, 0);
  const netProfit = income - expense;

  const totalAssets = assets.reduce((sum, row) => sum + row.amount, 0);
  const totalLiabilities = liabilities.reduce((sum, row) => sum + row.amount, 0);
  const totalEquity =
    equity.reduce((sum, row) => sum + row.amount, 0) + netProfit;

  return {
    assets,
    liabilities,
    equity,
    totalAssets,
    totalLiabilities,
    totalEquity,
    difference: totalAssets - (totalLiabilities + totalEquity),
  };
}

export interface CashFlowRow {
  date: Date;
  memo: string;
  amount: number;
  category: "operating" | "investing" | "financing";
}

export interface CashFlow {
  opening: number;
  operating: number;
  investing: number;
  financing: number;
  net: number;
  closing: number;
  rows: CashFlowRow[];
}

const CASH_CODES = ["1000", "1010", "1020"];

/**
 * Simplified indirect-to-direct cash flow: the net cash effect of each journal,
 * classified by its non-cash counter-accounts.
 */
export async function getCashFlow(
  businessId: string,
  range: DateRange,
): Promise<CashFlow> {
  const { journals } = await collections();

  const [openingRow] = await journals
    .aggregate<{ _id: null; debit: number; credit: number }>([
      { $match: { businessId, date: { $lt: range.from } } },
      { $unwind: "$lines" },
      { $match: { "lines.accountCode": { $in: CASH_CODES } } },
      {
        $group: {
          _id: null,
          debit: { $sum: "$lines.debit" },
          credit: { $sum: "$lines.credit" },
        },
      },
    ])
    .toArray();
  const opening = (openingRow?.debit ?? 0) - (openingRow?.credit ?? 0);

  const docs = await journals
    .find({ businessId, date: { $gte: range.from, $lte: range.to } })
    .sort({ date: 1 })
    .toArray();

  const rows: CashFlowRow[] = [];
  for (const doc of docs) {
    const net = doc.lines
      .filter((line) => CASH_CODES.includes(line.accountCode))
      .reduce((sum, line) => sum + line.debit - line.credit, 0);
    if (net === 0) continue;

    const counterparts = doc.lines
      .filter((line) => !CASH_CODES.includes(line.accountCode))
      .map((line) => line.accountCode);
    const category = counterparts.some((code) => code.startsWith("14"))
      ? "investing"
      : counterparts.some((code) => code.startsWith("24") || code.startsWith("3"))
        ? "financing"
        : "operating";

    rows.push({ date: doc.date, memo: doc.memo, amount: net, category });
  }

  const byCategory = (category: CashFlowRow["category"]) =>
    rows
      .filter((row) => row.category === category)
      .reduce((sum, row) => sum + row.amount, 0);
  const operating = byCategory("operating");
  const investing = byCategory("investing");
  const financing = byCategory("financing");
  const net = operating + investing + financing;

  return {
    opening,
    operating,
    investing,
    financing,
    net,
    closing: opening + net,
    rows,
  };
}
