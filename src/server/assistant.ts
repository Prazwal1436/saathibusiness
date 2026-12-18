import "server-only";

import { collections } from "@/lib/collections";
import { fiscalPeriodRange, parseDateRange } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { getAnalytics } from "@/server/analytics";
import {
  getProfitAndLoss,
  getTrialBalance,
  getVatSummary,
} from "@/server/operations";

export interface AssistantSource {
  label: string;
  href: string;
}

export interface AssistantAnswer {
  intent: string;
  summary: string;
  bullets: string[];
  sources: AssistantSource[];
  followUps: string[];
}

export const ASSISTANT_SUGGESTIONS = [
  "Which products are selling slowly?",
  "Which customers have overdue balances?",
  "How much do I owe suppliers?",
  "Are any orders delayed?",
  "What profit did I make this month?",
  "What is my VAT position this month?",
  "What tax rules are stored?",
  "What is low on stock?",
  "How much cash and bank do I have?",
];

function inputValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function fallback(): AssistantAnswer {
  return {
    intent: "help",
    summary:
      "I only answer from records in this business, so I could not match that question to a report. I never guess numbers.",
    bullets: [],
    sources: [],
    followUps: ASSISTANT_SUGGESTIONS,
  };
}

/**
 * Deterministic, data-backed assistant. It reads records, explains stored
 * verified rules and suggests actions, but it never writes or changes a
 * financial transaction.
 */
export async function askAssistant(input: {
  businessId: string;
  question: string;
}): Promise<AssistantAnswer> {
  const question = input.question.trim();
  if (!question) return fallback();

  const q = question.toLowerCase();
  const has = (...words: string[]) => words.some((word) => q.includes(word));
  const businessId = input.businessId;

  const { businesses, orders, parties, products, purchases, sales, taxRules } =
    await collections();
  const business = await businesses.findOne({ _id: businessId });

  // Tax rules / rates -------------------------------------------------------
  if (has("tax rule", "rate", "law", "कर दर", "नियम")) {
    const rules = await taxRules
      .find({ businessId })
      .sort({ effectiveFrom: -1 })
      .limit(50)
      .toArray();
    const verified = rules.filter((rule) => rule.verified);
    if (verified.length === 0) {
      return {
        intent: "tax_rules",
        summary:
          "No verified tax rule is stored for this business, so I cannot quote a rate or a legal requirement.",
        bullets: rules.slice(0, 5).map(
          (rule) =>
            `${rule.code} ${rule.rate}% from ${formatDate(rule.effectiveFrom)} (unverified)`,
        ),
        sources: [{ label: "Tax rules", href: `/business/${businessId}/tax` }],
        followUps: [
          "Ask your accountant to add the IRD rate with its official source and effective date.",
        ],
      };
    }
    return {
      intent: "tax_rules",
      summary: `I found ${verified.length} verified tax rule${verified.length === 1 ? "" : "s"}. These are stored rates, not a substitute for your accountant.`,
      bullets: verified.slice(0, 6).map(
        (rule) =>
          `${rule.kind.toUpperCase()} ${rule.code}: ${rule.rate}% from ${formatDate(rule.effectiveFrom)}${rule.source ? ` · source: ${rule.source}` : ""}`,
      ),
      sources: [{ label: "Tax rules", href: `/business/${businessId}/tax` }],
      followUps: [
        `${verified[0].name} को दर ${verified[0].rate}% हो, ${formatDate(verified[0].effectiveFrom)} देखि लागू। लेखापालसँग पुष्टि गर्नुहोस्।`,
      ],
    };
  }

  // VAT position -----------------------------------------------------------
  if (has("vat", "मूल्य अभिवृद्धि")) {
    const range = parseDateRange(
      inputValue(new Date(new Date().getFullYear(), new Date().getMonth(), 1)),
      inputValue(new Date()),
    );
    const vat = await getVatSummary(businessId, range);
    return {
      intent: "vat",
      summary: `This month: output VAT ${formatPaisa(vat.outputVat)}, eligible input VAT ${formatPaisa(vat.inputVat)}, net ${formatPaisa(vat.netPayable)} ${vat.netPayable >= 0 ? "payable" : "in credit"}.`,
      bullets: [
        `Taxable sales: ${formatPaisa(vat.taxableSales)} from ${vat.salesCount} invoice(s).`,
        `Taxable purchases: ${formatPaisa(vat.taxablePurchases)} from ${vat.purchaseCount} bill(s).`,
        vat.ineligibleInputVat > 0
          ? `Excluded input VAT (not claimable): ${formatPaisa(vat.ineligibleInputVat)}.`
          : "No input VAT was excluded as ineligible.",
        "This is a worksheet, not a filed VAT return.",
      ],
      sources: [
        { label: "Reports", href: `/business/${businessId}/reports` },
        { label: "Bikri Bivaran", href: `/business/${businessId}/bikri-bivaran` },
        { label: "Kharid Bivaran", href: `/business/${businessId}/kharid-bivaran` },
      ],
      followUps: ["Review the VAT worksheet with your accountant before filing."],
    };
  }

  // Profit -----------------------------------------------------------------
  if (has("profit", "margin", "earn", "नाफा", "मुनाफा")) {
    const now = new Date();
    const startMonth = business?.fiscalYearStartMonth ?? 7;
    let range;
    if (has("year", "annual", "वर्ष")) {
      const block = fiscalPeriodRange(now, startMonth, 12);
      range = parseDateRange(inputValue(block.from), inputValue(block.to));
    } else if (has("quarter", "त्रैमास")) {
      const block = fiscalPeriodRange(now, startMonth, 3);
      range = parseDateRange(inputValue(block.from), inputValue(block.to));
    } else {
      range = parseDateRange(
        inputValue(new Date(now.getFullYear(), now.getMonth(), 1)),
        inputValue(now),
      );
    }

    const pnl = await getProfitAndLoss(businessId, range);
    const topIncome = [...pnl.income].sort((a, b) => b.amount - a.amount).slice(0, 3);
    const topExpense = [...pnl.expenses].sort((a, b) => b.amount - a.amount).slice(0, 3);
    return {
      intent: "profit",
      summary: `Net profit for ${formatDate(range.from)} – ${formatDate(range.to)} is ${formatPaisa(pnl.netProfit)} (income ${formatPaisa(pnl.totalIncome)} − expenses ${formatPaisa(pnl.totalExpense)}).`,
      bullets: [
        ...topIncome.map((row) => `Income · ${row.name}: ${formatPaisa(row.amount)}`),
        ...topExpense.map((row) => `Expense · ${row.name}: ${formatPaisa(row.amount)}`),
        pnl.netProfit < 0
          ? "The period is a loss. Check the largest expense lines."
          : "Positive result for the period.",
      ],
      sources: [
        { label: "Books", href: `/business/${businessId}/books` },
        { label: "Analytics", href: `/business/${businessId}/analytics` },
      ],
      followUps: ["Ask for a quarter or fiscal year by saying “this quarter” or “this year”."],
    };
  }

  // Slow-moving stock ------------------------------------------------------
  if (has("slow", "dead stock", "not selling", "नबिकेको", "कम बिक्री")) {
    const now = new Date();
    const range = parseDateRange(
      inputValue(new Date(now.getTime() - 90 * 86400000)),
      inputValue(now),
    );
    const analytics = await getAnalytics(businessId, { range });
    return {
      intent: "slow_stock",
      summary:
        analytics.slowMoving.length === 0
          ? "Every stocked product sold at least once in the last 90 days."
          : `${analytics.slowMoving.length} product${analytics.slowMoving.length === 1 ? "" : "s"} had no sales in the last 90 days, worth ${formatPaisa(analytics.slowMoving.reduce((sum, row) => sum + row.value, 0))}.`,
      bullets: analytics.slowMoving
        .slice(0, 6)
        .map((row) => `${row.name}: ${row.stockQty} on hand · ${formatPaisa(row.value)}`),
      sources: [
        { label: "Inventory", href: `/business/${businessId}/inventory` },
        { label: "Analytics", href: `/business/${businessId}/analytics` },
      ],
      followUps: ["Consider a bundle, a small discount, or moving stock to another branch."],
    };
  }

  // Overdue customer balances ---------------------------------------------
  if (has("overdue", "receivable", "customer owe", "उधारो", "बाँकी")) {
    const open = await sales
      .find({ businessId, status: "posted", $expr: { $lt: ["$paidAmount", "$total"] } })
      .sort({ date: 1 })
      .limit(500)
      .toArray();
    const cutoff = new Date(Date.now() - 30 * 86400000);
    const overdue = open.filter((sale) => sale.date < cutoff);
    const byCustomer = new Map<string, number>();
    for (const sale of overdue) {
      byCustomer.set(
        sale.customerName,
        (byCustomer.get(sale.customerName) ?? 0) + (sale.total - sale.paidAmount),
      );
    }
    const ranked = [...byCustomer.entries()].sort((a, b) => b[1] - a[1]);
    return {
      intent: "overdue_customers",
      summary:
        ranked.length === 0
          ? "No customer invoice is more than 30 days overdue."
          : `${ranked.length} customer${ranked.length === 1 ? "" : "s"} are overdue, totalling ${formatPaisa(ranked.reduce((sum, [, amount]) => sum + amount, 0))}.`,
      bullets: ranked.slice(0, 6).map(([name, amount]) => `${name}: ${formatPaisa(amount)}`),
      sources: [
        { label: "Khata", href: `/business/${businessId}/khata` },
        { label: "Payments", href: `/business/${businessId}/payments` },
      ],
      followUps: ["Send a statement from the customer's profile, then record the payment."],
    };
  }

  // Supplier payable -------------------------------------------------------
  if (has("supplier", "payable", "owe", "सप्लायर", "तिर्नु")) {
    const supplierDocs = await parties
      .find({ businessId, balance: { $lt: 0 } })
      .sort({ balance: 1 })
      .limit(6)
      .toArray();
    const total = supplierDocs.reduce((sum, party) => sum - party.balance, 0);
    const upcoming = await purchases
      .find({
        businessId,
        kind: { $ne: "return" },
        dueDate: { $gte: new Date(), $lte: new Date(Date.now() + 7 * 86400000) },
        $expr: { $lt: ["$paidAmount", "$total"] },
      })
      .sort({ dueDate: 1 })
      .limit(5)
      .toArray();
    return {
      intent: "supplier_payable",
      summary: `You owe suppliers about ${formatPaisa(total)}.`,
      bullets: [
        ...supplierDocs.map((party) => `${party.name}: ${formatPaisa(-party.balance)}`),
        ...upcoming.map(
          (purchase) =>
            `Due ${formatDate(purchase.dueDate)} · ${purchase.supplierName} ${formatPaisa(purchase.total - purchase.paidAmount)}`,
        ),
      ],
      sources: [
        { label: "Khata", href: `/business/${businessId}/khata` },
        { label: "Purchases", href: `/business/${businessId}/purchases` },
      ],
      followUps: ["Settle several bills at once from the supplier's Khata page."],
    };
  }

  // Delayed orders ---------------------------------------------------------
  if (has("delay", "late order", "pending delivery", "ढिलो", "अर्डर")) {
    const delayed = await orders
      .find({
        businessId,
        dueDate: { $lt: new Date() },
        status: { $nin: ["closed", "cancelled", "fulfilled"] },
      })
      .sort({ dueDate: 1 })
      .limit(20)
      .toArray();
    return {
      intent: "delayed_orders",
      summary:
        delayed.length === 0
          ? "No open order is past its due date."
          : `${delayed.length} order${delayed.length === 1 ? " is" : "s are"} past the delivery date.`,
      bullets: delayed
        .slice(0, 6)
        .map(
          (order) =>
            `${order.orderNumber} · ${order.customerName} · due ${formatDate(order.dueDate)} · ${order.status.replace(/_/g, " ")}`,
        ),
      sources: [{ label: "Orders", href: `/business/${businessId}/orders` }],
      followUps: ["Open an order to update its status or contact the customer."],
    };
  }

  // Low stock --------------------------------------------------------------
  if (has("low", "reorder", "shortage", "स्टक")) {
    const low = await products
      .find({
        businessId,
        status: "active",
        reorderLevel: { $gt: 0 },
        $expr: { $lte: ["$stockQty", "$reorderLevel"] },
      })
      .limit(20)
      .toArray();
    return {
      intent: "low_stock",
      summary:
        low.length === 0
          ? "Nothing is at its reorder level."
          : `${low.length} product${low.length === 1 ? "" : "s"} are at or below the reorder level.`,
      bullets: low
        .slice(0, 8)
        .map((product) => `${product.name}: ${product.stockQty} ${product.unit} left (reorder at ${product.reorderLevel})`),
      sources: [{ label: "Inventory", href: `/business/${businessId}/inventory` }],
      followUps: ["Raise a purchase order or adjust the reorder level if demand changed."],
    };
  }

  // Cash and bank ----------------------------------------------------------
  if (has("cash", "bank", "wallet", "balance", "बैंक", "नगद")) {
    const trial = await getTrialBalance(businessId);
    const rows = trial.rows.filter((row) => ["1000", "1010", "1020"].includes(row.code));
    const total = rows.reduce((sum, row) => sum + row.balance, 0);
    return {
      intent: "cash_position",
      summary: `Cash, bank and wallets total ${formatPaisa(total)} in the ledger.`,
      bullets: rows.map((row) => `${row.name}: ${formatPaisa(row.balance)}`),
      sources: [
        { label: "Accounts", href: `/business/${businessId}/accounts` },
        { label: "Books", href: `/business/${businessId}/books` },
      ],
      followUps: ["Reconcile each account against its bank or wallet statement."],
    };
  }

  return fallback();
}
