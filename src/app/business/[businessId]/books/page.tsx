import { Suspense } from "react";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, SectionCard, StatCard } from "@/components/admin/Ui";
import { parseDateRange } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";
import {
  getBalanceSheet,
  getCashFlow,
  getProfitAndLoss,
  type StatementAccountRow,
} from "@/server/operations";

export default function BooksPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Books params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const inputClass =
  "h-9 rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 focus:border-brand-400 focus:bg-white focus:outline-none";

function AccountRows({
  rows,
  total,
  totalLabel,
}: {
  rows: StatementAccountRow[];
  total: number;
  totalLabel: string;
}) {
  return (
    <table className="w-full text-left text-[10.5px]">
      <tbody className="divide-y divide-line/60">
        {rows.map((row) => (
          <tr key={row.code}>
            <td className="py-1.5 pr-2 font-semibold text-ink-600">
              {row.name} <span className="font-mono text-[8px] text-ink-400">{row.code}</span>
            </td>
            <td className="py-1.5 text-right font-bold text-ink-800 tabular">
              {formatPaisa(row.amount)}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="border-t border-line text-[11px] font-extrabold text-ink-900">
          <td className="pt-1.5">{totalLabel}</td>
          <td className="pt-1.5 text-right tabular">{formatPaisa(total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

async function Books({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { businessId } = await params;
  const { from, to } = await searchParams;
  await requireBusinessAccess(businessId);

  const range = parseDateRange(from, to);
  const [pnl, sheet, cash] = await Promise.all([
    getProfitAndLoss(businessId, range),
    getBalanceSheet(businessId),
    getCashFlow(businessId, range),
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Accounting
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Books &amp; statements
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            Every figure comes from posted double-entry journals · {formatDate(range.from)} – {formatDate(range.to)}
          </p>
        </div>
        <form className="flex flex-wrap items-end gap-2" action={`/business/${businessId}/books`}>
          <label className="block">
            <span className="mb-1 block text-[9px] font-bold uppercase tracking-[0.08em] text-ink-400">From</span>
            <input name="from" type="date" defaultValue={range.fromInput} className={inputClass} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[9px] font-bold uppercase tracking-[0.08em] text-ink-400">To</span>
            <input name="to" type="date" defaultValue={range.toInput} className={inputClass} />
          </label>
          <button type="submit" className="h-9 rounded-lg bg-ink-950 px-3.5 text-[10.5px] font-extrabold text-white hover:bg-ink-800">
            Apply
          </button>
        </form>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Net profit" value={formatPaisa(pnl.netProfit)} hint="Income − expenses in range" icon="trend" tone={pnl.netProfit >= 0 ? "brand" : "gold"} />
        <StatCard label="Total assets" value={formatPaisa(sheet.totalAssets)} hint="Balance sheet" icon="layers" tone="sky" />
        <StatCard label="Cash closing" value={formatPaisa(cash.closing)} hint={`Opening ${formatPaisa(cash.opening)}`} icon="banknote" tone="gold" />
        <StatCard label="Sheet difference" value={formatPaisa(sheet.difference)} hint={sheet.difference === 0 ? "Balanced" : "Investigate"} icon="calculator" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <SectionCard title="Profit & loss" description="Income minus expenses for the selected range.">
          <p className="mb-2 text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">Income</p>
          <AccountRows rows={pnl.income} total={pnl.totalIncome} totalLabel="Total income" />
          <p className="mb-2 mt-4 text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">Expenses</p>
          <AccountRows rows={pnl.expenses} total={pnl.totalExpense} totalLabel="Total expenses" />
          <div className="mt-3 flex items-center justify-between rounded-xl bg-sand-50 px-3 py-2.5">
            <span className="text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-ink-500">Net profit</span>
            <span className={`text-[14px] font-extrabold ${pnl.netProfit >= 0 ? "text-brand-700" : "text-red-600"}`}>
              {formatPaisa(pnl.netProfit)}
            </span>
          </div>
        </SectionCard>

        <SectionCard
          title="Balance sheet"
          description="As of now. Unclosed profit is included in equity."
          action={<Badge tone={sheet.difference === 0 ? "brand" : "red"}>{sheet.difference === 0 ? "Balanced" : formatPaisa(sheet.difference)}</Badge>}
        >
          <p className="mb-2 text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">Assets</p>
          <AccountRows rows={sheet.assets} total={sheet.totalAssets} totalLabel="Total assets" />
          <p className="mb-2 mt-4 text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">Liabilities</p>
          <AccountRows rows={sheet.liabilities} total={sheet.totalLiabilities} totalLabel="Total liabilities" />
          <p className="mb-2 mt-4 text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">Equity</p>
          <AccountRows rows={sheet.equity} total={sheet.totalEquity} totalLabel="Total equity (incl. profit)" />
        </SectionCard>
      </div>

      <SectionCard title="Cash flow" description="Net cash effect of each journal, classified by its counter-accounts.">
        <div className="grid gap-3 sm:grid-cols-5">
          {[
            ["Opening", cash.opening],
            ["Operating", cash.operating],
            ["Investing", cash.investing],
            ["Financing", cash.financing],
            ["Closing", cash.closing],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border border-line bg-sand-50 p-3">
              <p className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">{label}</p>
              <p className="mt-1 text-[12.5px] font-extrabold text-ink-900 tabular">{formatPaisa(Number(value))}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 max-h-[320px] overflow-auto">
          <table className="w-full min-w-[420px] text-left text-[10.5px]">
            <thead className="sticky top-0 bg-white">
              <tr className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                <th className="pb-2">Date</th>
                <th className="pb-2">Entry</th>
                <th className="pb-2">Class</th>
                <th className="pb-2 text-right">Cash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {cash.rows.map((row, index) => (
                <tr key={index}>
                  <td className="py-1.5 pr-2 font-semibold text-ink-400">{formatDate(row.date)}</td>
                  <td className="py-1.5 pr-2 font-bold text-ink-700">{row.memo}</td>
                  <td className="py-1.5 pr-2">
                    <Badge tone={row.category === "operating" ? "sky" : row.category === "investing" ? "violet" : "amber"}>
                      {row.category}
                    </Badge>
                  </td>
                  <td className={`py-1.5 text-right font-extrabold tabular ${row.amount < 0 ? "text-red-600" : "text-brand-700"}`}>
                    {formatPaisa(row.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
