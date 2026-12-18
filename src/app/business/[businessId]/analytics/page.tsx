import { Suspense } from "react";
import { PageSkeleton } from "@/components/admin/Loading";
import { EmptyState, SectionCard, StatCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { parseDateRange } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";
import { getAnalytics } from "@/server/analytics";

export default function AnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ from?: string; to?: string; branchId?: string; productId?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Analytics params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const inputClass =
  "h-9 rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Analytics({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ from?: string; to?: string; branchId?: string; productId?: string }>;
}) {
  const { businessId } = await params;
  const { from, to, branchId, productId } = await searchParams;
  await requireBusinessAccess(businessId);

  const range = parseDateRange(from, to);
  const { branches, products } = await collections();
  const [branchDocs, productDocs, data] = await Promise.all([
    branches.find({ businessId }).sort({ isMain: -1, name: 1 }).toArray(),
    products.find({ businessId, status: "active" }).sort({ name: 1 }).limit(500).toArray(),
    getAnalytics(businessId, {
      range,
      branchId: branchId || null,
      productId: productId || null,
    }),
  ]);

  const maxMonth = Math.max(1, ...data.salesByMonth.map((row) => row.total));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Analytics
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Reports &amp; business analytics
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            {formatDate(range.from)} – {formatDate(range.to)} · from posted records only
          </p>
        </div>
        <form className="flex flex-wrap items-end gap-2" action={`/business/${businessId}/analytics`}>
          <input name="from" type="date" defaultValue={range.fromInput} aria-label="From" className={inputClass} />
          <input name="to" type="date" defaultValue={range.toInput} aria-label="To" className={inputClass} />
          <select name="branchId" defaultValue={branchId ?? ""} aria-label="Branch" className={inputClass}>
            <option value="">All branches</option>
            {branchDocs.map((branch) => (
              <option key={branch._id} value={branch._id}>{branch.name}</option>
            ))}
          </select>
          <select name="productId" defaultValue={productId ?? ""} aria-label="Product" className={inputClass}>
            <option value="">All products</option>
            {productDocs.map((product) => (
              <option key={product._id} value={product._id}>{product.name}</option>
            ))}
          </select>
          <button type="submit" className="h-9 rounded-lg bg-ink-950 px-3.5 text-[10.5px] font-extrabold text-white hover:bg-ink-800">
            Apply
          </button>
        </form>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Sales" value={formatPaisa(data.salesTotal)} hint={`${data.salesCount} invoices`} icon="receipt" />
        <StatCard label="Purchases" value={formatPaisa(data.purchasesTotal)} hint="Net of returns" icon="truck" tone="gold" />
        <StatCard label="Gross profit" value={formatPaisa(data.grossProfit)} hint="Revenue − COGS" icon="trend" tone="sky" />
        <StatCard label="Net profit" value={formatPaisa(data.netProfit)} hint="After operating costs" icon="calculator" tone="violet" />
        <StatCard label="Receivables" value={formatPaisa(data.receivables)} hint="Owed by customers" icon="wallet" />
        <StatCard label="Supplier liabilities" value={formatPaisa(data.payables)} hint="Owed to suppliers" icon="truck" tone="gold" />
        <StatCard label="Production cost" value={formatPaisa(data.productionCost)} hint="Completed work orders" icon="layers" tone="sky" />
        <StatCard label="Staff expense" value={formatPaisa(data.staffExpense)} hint="Approved payroll" icon="users" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <SectionCard title="Sales trend" description="Posted sales by month in the selected range.">
          {data.salesByMonth.length === 0 ? (
            <EmptyState icon="chart" title="No sales in range" body="Widen the dates or post an invoice." />
          ) : (
            <ul className="space-y-2.5">
              {data.salesByMonth.map((row) => (
                <li key={row.label}>
                  <div className="mb-1 flex items-center justify-between text-[9.5px] font-bold text-ink-500">
                    <span>{row.label}</span>
                    <span className="text-ink-800">{formatPaisa(row.total)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-sand-100">
                    <div
                      className="h-2 rounded-full bg-brand-500"
                      style={{ width: `${Math.max(3, Math.round((row.total / maxMonth) * 100))}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Best sellers" description="By sales value in the selected range.">
          {data.bestSellers.length === 0 ? (
            <p className="text-[10.5px] text-ink-400">Nothing sold in this range.</p>
          ) : (
            <ul className="divide-y divide-line/70">
              {data.bestSellers.map((row) => (
                <li key={row.name} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-[10.5px] font-bold text-ink-800">{row.name}</p>
                    <p className="text-[8.5px] font-semibold text-ink-400">{row.qty} sold</p>
                  </div>
                  <span className="text-[10.5px] font-extrabold text-ink-800 tabular">{formatPaisa(row.value)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Slow-moving stock" description="On hand but not sold in this range.">
          {data.slowMoving.length === 0 ? (
            <p className="text-[10.5px] text-ink-400">No idle stock found.</p>
          ) : (
            <ul className="divide-y divide-line/70">
              {data.slowMoving.map((row) => (
                <li key={row.name} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-[10.5px] font-bold text-ink-800">{row.name}</p>
                    <p className="text-[8.5px] font-semibold text-ink-400">{row.stockQty} on hand</p>
                  </div>
                  <span className="text-[10.5px] font-extrabold text-amber-700 tabular">{formatPaisa(row.value)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Beyond sales" description="Production, projects, recurring services and orders.">
          <dl className="space-y-2 text-[11px]">
            {[
              ["Project invoiced", formatPaisa(data.projectInvoiced)],
              ["Project costs", formatPaisa(data.projectCost)],
              ["Project margin", formatPaisa(data.projectInvoiced - data.projectCost)],
              ["Recurring service revenue", formatPaisa(data.recurringRevenue)],
              ["Order margin (value − production)", formatPaisa(data.orderMargin)],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-3 border-b border-line/60 pb-2 last:border-0 last:pb-0">
                <dt className="font-semibold text-ink-400">{label}</dt>
                <dd className="font-extrabold text-ink-800 tabular">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[9px] leading-relaxed text-ink-400">
            Every figure is derived from the same records as the ledgers. Branch
            and product filters apply where a record carries them; supplier and
            employee details live on their own pages.
          </p>
        </SectionCard>
      </div>
    </div>
  );
}
