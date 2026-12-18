import { Suspense } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";
import { PageSkeleton } from "@/components/admin/Loading";
import { EmptyState, SectionCard, StatCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { CHART_OF_ACCOUNTS } from "@/server/accounting";
import { requireBusinessAccess } from "@/server/auth";

export default function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ tab?: string; from?: string; to?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reports params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const inputClass =
  "h-9 rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 focus:border-brand-400 focus:bg-white focus:outline-none";

const TABS = [
  { key: "sales", label: "Sales register" },
  { key: "purchases", label: "Purchase register" },
  { key: "vat", label: "VAT worksheet" },
  { key: "stock", label: "Stock" },
  { key: "trial", label: "Trial balance" },
  { key: "pnl", label: "Profit & loss" },
  { key: "balance", label: "Balance sheet" },
] as const;

function startOfMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
}

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

async function Reports({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ tab?: string; from?: string; to?: string }>;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  await requireBusinessAccess(businessId);

  const tab = TABS.some((entry) => entry.key === query.tab) ? query.tab! : "sales";
  const fromRaw = query.from || startOfMonth();
  const toRaw = query.to || today();
  const from = new Date(`${fromRaw}T00:00:00`);
  const to = new Date(`${toRaw}T23:59:59.999`);

  const { sales, purchases, products, parties, journals } = await collections();
  const dateFilter = { businessId, date: { $gte: from, $lte: to } };

  const [saleDocs, purchaseDocs, productDocs, partyDocs, rangeJournals, allJournals] =
    await Promise.all([
      sales.find({ ...dateFilter, status: "posted" }).sort({ date: 1 }).limit(1000).toArray(),
      purchases.find(dateFilter).sort({ date: 1 }).limit(1000).toArray(),
      products.find({ businessId }).sort({ name: 1 }).limit(1000).toArray(),
      parties.find({ businessId }).sort({ name: 1 }).limit(500).toArray(),
      journals.find(dateFilter).limit(5000).toArray(),
      journals.find({ businessId, date: { $lte: to } }).limit(5000).toArray(),
    ]);

  const saleTotal = saleDocs.reduce((sum, doc) => sum + doc.total, 0);
  const saleVat = saleDocs.reduce((sum, doc) => sum + doc.taxAmount, 0);
  const purchaseTotal = purchaseDocs.reduce((sum, doc) => sum + doc.total, 0);
  const purchaseVat = purchaseDocs.reduce((sum, doc) => sum + doc.taxAmount, 0);
  const stockValue = productDocs.reduce((sum, product) => sum + product.stockQty * product.avgCost, 0);

  const tabQuery = (key: string) => `?tab=${key}&from=${fromRaw}&to=${toRaw}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Reports
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Registers & financial reports
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            {formatDate(from)} – {formatDate(to)} · generated from posted documents and journals, never marked as filed.
          </p>
        </div>
        <form className="flex flex-wrap items-end gap-2" action={`/business/${businessId}/reports`}>
          <input type="hidden" name="tab" value={tab} />
          <label className="block">
            <span className="mb-1 block text-[9px] font-extrabold uppercase tracking-[0.1em] text-ink-400">From</span>
            <input name="from" type="date" defaultValue={fromRaw} className={inputClass} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[9px] font-extrabold uppercase tracking-[0.1em] text-ink-400">To</span>
            <input name="to" type="date" defaultValue={toRaw} className={inputClass} />
          </label>
          <button type="submit" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-ink-950 px-3.5 text-[10.5px] font-extrabold text-white hover:bg-ink-800">
            <Icon name="search" size={12} />
            Apply
          </button>
        </form>
      </div>

      <div className="flex flex-wrap gap-1.5 overflow-x-auto">
        {TABS.map((entry) => (
          <Link
            key={entry.key}
            href={`/business/${businessId}/reports${tabQuery(entry.key)}`}
            className={`inline-flex shrink-0 items-center rounded-full border px-3.5 py-1.5 text-[11px] font-bold transition-colors ${
              tab === entry.key
                ? "border-ink-950 bg-ink-950 text-white"
                : "border-line bg-white text-ink-500 hover:border-ink-300"
            }`}
          >
            {entry.label}
          </Link>
        ))}
      </div>

      {tab === "sales" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Sales" value={formatPaisa(saleTotal)} hint={`${saleDocs.length} invoices`} icon="receipt" />
            <StatCard label="Output VAT" value={formatPaisa(saleVat)} hint="On posted invoices" icon="file" tone="sky" />
            <StatCard label="Net of VAT" value={formatPaisa(saleTotal - saleVat)} hint="Revenue in period" icon="chart" tone="gold" />
          </div>
          <SectionCard title="Bikri Bivaran (sales book)" description="Every posted invoice in the period.">
            {saleDocs.length === 0 ? (
              <EmptyState icon="receipt" title="No sales in this period" body="Change the date range or post a sale." />
            ) : (
              <ReportTable
                head={["Date", "Invoice", "Customer", "Taxable", "VAT", "Total"]}
                rows={saleDocs.map((doc) => [
                  formatDate(doc.date),
                  doc.invoiceNumber,
                  doc.customerName,
                  formatPaisa(doc.subtotal),
                  formatPaisa(doc.taxAmount),
                  formatPaisa(doc.total),
                ])}
                footer={["Total", "", "", formatPaisa(saleTotal - saleVat), formatPaisa(saleVat), formatPaisa(saleTotal)]}
              />
            )}
          </SectionCard>
        </div>
      )}

      {tab === "purchases" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Purchases" value={formatPaisa(purchaseTotal)} hint={`${purchaseDocs.length} bills`} icon="truck" />
            <StatCard label="Input VAT" value={formatPaisa(purchaseVat)} hint="Only if the bill supports it" icon="file" tone="sky" />
            <StatCard label="Net of VAT" value={formatPaisa(purchaseTotal - purchaseVat)} hint="Goods received value" icon="box" tone="gold" />
          </div>
          <SectionCard title="Kharid Bivaran (purchase book)" description="Supplier bills recorded in the period.">
            {purchaseDocs.length === 0 ? (
              <EmptyState icon="truck" title="No purchases in this period" body="Change the date range or record a purchase." />
            ) : (
              <ReportTable
                head={["Date", "Supplier invoice", "Supplier", "Taxable", "VAT", "Total"]}
                rows={purchaseDocs.map((doc) => [
                  formatDate(doc.date),
                  doc.invoiceNumber,
                  doc.supplierName,
                  formatPaisa(doc.subtotal),
                  formatPaisa(doc.taxAmount),
                  formatPaisa(doc.total),
                ])}
                footer={["Total", "", "", formatPaisa(purchaseTotal - purchaseVat), formatPaisa(purchaseVat), formatPaisa(purchaseTotal)]}
              />
            )}
          </SectionCard>
        </div>
      )}

      {tab === "vat" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Output VAT" value={formatPaisa(saleVat)} hint="Sales" icon="trend" />
            <StatCard label="Input VAT" value={formatPaisa(purchaseVat)} hint="Purchases" icon="truck" tone="sky" />
            <StatCard
              label={saleVat - purchaseVat >= 0 ? "VAT payable" : "VAT credit"}
              value={formatPaisa(Math.abs(saleVat - purchaseVat))}
              hint="Output − input"
              icon="calculator"
              tone="gold"
            />
          </div>
          <SectionCard title="VAT worksheet" description="A working paper only. Verify rates, eligibility and formats with your CA and IRD before filing.">
            <dl className="space-y-2.5 text-[11.5px]">
              {[
                ["Output VAT on sales", formatPaisa(saleVat)],
                ["Less: input VAT on purchases", formatPaisa(purchaseVat)],
                [saleVat - purchaseVat >= 0 ? "Net VAT payable" : "Net VAT credit carried", formatPaisa(Math.abs(saleVat - purchaseVat))],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3 border-b border-line/60 pb-2.5 last:border-0 last:pb-0">
                  <dt className="font-semibold text-ink-400">{label}</dt>
                  <dd className="font-extrabold text-ink-900">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2.5 text-[9.5px] leading-relaxed text-amber-800">
              This is not a filed return. Closing a tax period, amendments and submission remain review-gated.
            </p>
          </SectionCard>
        </div>
      )}

      {tab === "stock" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Stock value" value={formatPaisa(stockValue)} hint="Weighted-average cost" icon="box" />
            <StatCard label="Items" value={productDocs.length} hint="With on-hand quantity" icon="layers" tone="sky" />
            <StatCard
              label="Low stock"
              value={productDocs.filter((product) => product.reorderLevel > 0 && product.stockQty <= product.reorderLevel).length}
              hint="At or below reorder level"
              icon="alert"
              tone="gold"
            />
          </div>
          <SectionCard title="Stock on hand" description="Derived from the movement ledger.">
            {productDocs.length === 0 ? (
              <EmptyState icon="box" title="No products" body="Add products from the inventory screen." />
            ) : (
              <ReportTable
                head={["Product", "SKU", "Qty", "Avg cost", "Value"]}
                rows={productDocs.map((product) => [
                  product.name,
                  product.sku,
                  `${product.stockQty} ${product.unit}`,
                  formatPaisa(product.avgCost),
                  formatPaisa(product.stockQty * product.avgCost),
                ])}
                footer={["Total", "", "", "", formatPaisa(stockValue)]}
              />
            )}
          </SectionCard>
        </div>
      )}

      {tab === "trial" && (
        <TrialBalance journals={rangeJournals.map((journal) => journal.lines)} />
      )}

      {tab === "pnl" && (
        <ProfitAndLoss journals={rangeJournals.map((journal) => journal.lines)} />
      )}

      {tab === "balance" && (
        <BalanceSheet
          journals={allJournals.map((journal) => journal.lines)}
          receivables={partyDocs.reduce((sum, party) => sum + Math.max(0, party.balance), 0)}
          payables={partyDocs.reduce((sum, party) => sum + Math.max(0, -party.balance), 0)}
        />
      )}
    </div>
  );
}

type Lines = { accountCode: string; accountName: string; debit: number; credit: number }[][];

function aggregate(lines: Lines): Map<string, { name: string; debit: number; credit: number }> {
  const map = new Map<string, { name: string; debit: number; credit: number }>();
  for (const journalLines of lines) {
    for (const line of journalLines) {
      const entry = map.get(line.accountCode) ?? { name: line.accountName, debit: 0, credit: 0 };
      entry.debit += line.debit;
      entry.credit += line.credit;
      map.set(line.accountCode, entry);
    }
  }
  return map;
}

function ReportTable({
  head,
  rows,
  footer,
}: {
  head: string[];
  rows: string[][];
  footer?: string[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-[11px]">
        <thead>
          <tr className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
            {head.map((cell, index) => (
              <th key={cell} className={`pb-2 ${index >= head.length - 3 ? "text-right" : ""}`}>
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line/70">
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className={`py-2 pr-2 font-semibold ${
                    cellIndex === 0 ? "font-bold text-ink-900" : "text-ink-600"
                  } ${cellIndex >= row.length - 3 ? "text-right tabular" : ""}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer && (
          <tfoot>
            <tr className="border-t border-line">
              {footer.map((cell, index) => (
                <td key={index} className={`py-2.5 pr-2 text-[11px] font-extrabold text-ink-900 ${index >= footer.length - 3 ? "text-right" : ""}`}>
                  {cell}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function TrialBalance({ journals }: { journals: Lines }) {
  const accounts = aggregate(journals);
  const sorted = [...accounts.entries()].sort(([a], [b]) => a.localeCompare(b));
  const totalDebit = sorted.reduce((sum, [, entry]) => sum + entry.debit, 0);
  const totalCredit = sorted.reduce((sum, [, entry]) => sum + entry.credit, 0);
  const rows = sorted.map(([code, entry]) => {
    const balance = entry.debit - entry.credit;
    return [
      `${code} · ${entry.name}`,
      formatPaisa(entry.debit),
      formatPaisa(entry.credit),
      formatPaisa(Math.abs(balance)),
      balance >= 0 ? "Dr" : "Cr",
    ];
  });

  return (
    <SectionCard title="Trial balance" description="All posted journals in the period. Debits must equal credits.">
      {rows.length === 0 ? (
        <EmptyState icon="book" title="No entries in this period" body="Post a sale or purchase to build the ledger." />
      ) : (
        <>
          <ReportTable
            head={["Account", "Debit", "Credit", "Balance", "Dr/Cr"]}
            rows={rows}
            footer={["Total", formatPaisa(totalDebit), formatPaisa(totalCredit), "", totalDebit === totalCredit ? "Balanced" : "Check"]}
          />
          <p className="mt-3 text-[9.5px] font-semibold text-ink-400">
            {totalDebit === totalCredit
              ? "Every posted journal is balanced."
              : "Warning: journal totals differ. Investigate before using these reports."}
          </p>
        </>
      )}
    </SectionCard>
  );
}

function ProfitAndLoss({ journals }: { journals: Lines }) {
  const accounts = aggregate(journals);
  const byType = (prefix: string) =>
    [...accounts.entries()]
      .filter(([code]) => code.startsWith(prefix))
      .map(([code, entry]) => {
        const chart = CHART_OF_ACCOUNTS.find((account) => account.code === code);
        const amount =
          chart?.type === "income" ? entry.credit - entry.debit : entry.debit - entry.credit;
        return { code, name: entry.name, amount };
      })
      .filter((entry) => entry.amount !== 0);

  const income = byType("4");
  const expenses = [...byType("5"), ...byType("6")];
  const totalIncome = income.reduce((sum, entry) => sum + entry.amount, 0);
  const totalExpense = expenses.reduce((sum, entry) => sum + entry.amount, 0);
  const cogs = expenses.filter((entry) => entry.code.startsWith("5")).reduce((sum, entry) => sum + entry.amount, 0);

  return (
    <SectionCard title="Profit & loss" description="Income and expenses from posted journals in the period.">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-[9px] font-extrabold uppercase tracking-[0.12em] text-ink-400">Income</p>
          <ReportList entries={income} empty="No income posted." />
          <p className="mt-2 flex justify-between border-t border-line pt-2 text-[11px] font-extrabold text-ink-900">
            <span>Total income</span>
            <span>{formatPaisa(totalIncome)}</span>
          </p>
        </div>
        <div>
          <p className="mb-2 text-[9px] font-extrabold uppercase tracking-[0.12em] text-ink-400">Expenses</p>
          <ReportList entries={expenses} empty="No expenses posted." />
          <p className="mt-2 flex justify-between border-t border-line pt-2 text-[11px] font-extrabold text-ink-900">
            <span>Total expenses</span>
            <span>{formatPaisa(totalExpense)}</span>
          </p>
        </div>
      </div>
      <div className="mt-4 grid gap-2 rounded-xl bg-ink-950 px-4 py-3 text-white sm:grid-cols-3">
        <div>
          <p className="text-[8.5px] font-extrabold uppercase tracking-[0.12em] text-white/40">Gross profit</p>
          <p className="mt-0.5 text-[14px] font-extrabold">{formatPaisa(totalIncome - cogs)}</p>
        </div>
        <div>
          <p className="text-[8.5px] font-extrabold uppercase tracking-[0.12em] text-white/40">Operating expenses</p>
          <p className="mt-0.5 text-[14px] font-extrabold">{formatPaisa(totalExpense - cogs)}</p>
        </div>
        <div>
          <p className="text-[8.5px] font-extrabold uppercase tracking-[0.12em] text-brand-300">Net profit</p>
          <p className="mt-0.5 text-[14px] font-extrabold">{formatPaisa(totalIncome - totalExpense)}</p>
        </div>
      </div>
    </SectionCard>
  );
}

function ReportList({
  entries,
  empty,
}: {
  entries: { code: string; name: string; amount: number }[];
  empty: string;
}) {
  if (entries.length === 0) {
    return <p className="text-[10px] text-ink-400">{empty}</p>;
  }
  return (
    <ul className="space-y-1.5">
      {entries.map((entry) => (
        <li key={entry.code} className="flex justify-between gap-3 text-[10.5px]">
          <span className="text-ink-500">{entry.name}</span>
          <span className="font-bold text-ink-800">{formatPaisa(entry.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

function BalanceSheet({
  journals,
  receivables,
  payables,
}: {
  journals: Lines;
  receivables: number;
  payables: number;
}) {
  const accounts = aggregate(journals);
  const balances: Record<string, number> = {};
  for (const [code, entry] of accounts) {
    const chart = CHART_OF_ACCOUNTS.find((account) => account.code === code);
    if (!chart) continue;
    const signed =
      chart.type === "asset" || chart.type === "expense"
        ? entry.debit - entry.credit
        : entry.credit - entry.debit;
    balances[chart.type] = (balances[chart.type] ?? 0) + signed;
  }

  const income = balances.income ?? 0;
  const expense = balances.expense ?? 0;
  const retained = income - expense;
  const assets = balances.asset ?? 0;
  const liabilities = balances.liability ?? 0;
  const equity = balances.equity ?? 0;
  const difference = assets - (liabilities + equity + retained);

  return (
    <SectionCard title="Balance sheet" description="All journals up to the end date, plus Khata balances.">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-[9px] font-extrabold uppercase tracking-[0.12em] text-ink-400">Assets</p>
          <ReportList
            entries={[
              { code: "ledger", name: "Ledger assets (cash, bank, inventory…)", amount: assets },
              { code: "ar", name: "Customer receivable (Khata)", amount: receivables },
            ]}
            empty="No assets."
          />
          <p className="mt-2 flex justify-between border-t border-line pt-2 text-[11px] font-extrabold text-ink-900">
            <span>Total assets</span>
            <span>{formatPaisa(assets + receivables)}</span>
          </p>
        </div>
        <div>
          <p className="mb-2 text-[9px] font-extrabold uppercase tracking-[0.12em] text-ink-400">Liabilities & equity</p>
          <ReportList
            entries={[
              { code: "ledger", name: "Ledger liabilities (VAT, payable…)", amount: liabilities },
              { code: "ap", name: "Supplier payable (Khata)", amount: payables },
              { code: "equity", name: "Owner's equity", amount: equity },
              { code: "retained", name: "Retained earnings (period)", amount: retained },
            ]}
            empty="None."
          />
          <p className="mt-2 flex justify-between border-t border-line pt-2 text-[11px] font-extrabold text-ink-900">
            <span>Total</span>
            <span>{formatPaisa(liabilities + payables + equity + retained)}</span>
          </p>
        </div>
      </div>
      <p className={`mt-3 rounded-xl px-3 py-2.5 text-[9.5px] font-semibold ${Math.abs(difference) <= 1 ? "bg-brand-50 text-brand-800" : "bg-amber-50 text-amber-800"}`}>
        {Math.abs(difference) <= 1
          ? "Assets equal liabilities plus equity (within rounding)."
          : `Assets and liabilities+equity differ by ${formatPaisa(Math.abs(difference))}. Opening balances or Khata entries may still be missing.`}
      </p>
    </SectionCard>
  );
}
