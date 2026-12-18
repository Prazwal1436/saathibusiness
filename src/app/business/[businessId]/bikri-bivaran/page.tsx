import { Suspense } from "react";
import Link from "next/link";
import { PageSkeleton } from "@/components/admin/Loading";
import {
  Badge,
  EmptyState,
  SectionCard,
  StatCard,
} from "@/components/admin/Ui";
import { PrintButton } from "@/components/business/PrintButton";
import { collections } from "@/lib/collections";
import { fiscalPeriodRange, parseDateRange } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";
import { getSalesRegister } from "@/server/sales-register";

export default function BikriBivaranPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BikriBivaran params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function inputValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const PRESETS: { key: string; label: string; months: number | null }[] = [
  { key: "day", label: "Daily", months: null },
  { key: "month", label: "Monthly", months: 1 },
  { key: "quarter", label: "Quarterly", months: 3 },
  { key: "four_month", label: "4-monthly", months: 4 },
  { key: "year", label: "Annual", months: 12 },
];

async function BikriBivaran({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  const { businessId } = await params;
  const { period, from, to } = await searchParams;
  const { business } = await requireBusinessAccess(businessId);

  const now = new Date();
  const startMonth = business.fiscalYearStartMonth ?? 7;
  const preset = PRESETS.find((entry) => entry.key === period);

  let range;
  if (period === "day") {
    range = parseDateRange(inputValue(now), inputValue(now));
  } else if (preset && preset.months) {
    const block = fiscalPeriodRange(now, startMonth, preset.months);
    range = parseDateRange(inputValue(block.from), inputValue(block.to));
  } else {
    range = parseDateRange(from, to);
  }

  const register = await getSalesRegister(businessId, range);
  const csvHref = `/api/reports/bikri-bivaran?businessId=${businessId}&from=${range.fromInput}&to=${range.toInput}`;

  const { orders, payments } = await collections();
  const [quotationCount, advanceRows] = await Promise.all([
    orders.countDocuments({ businessId, status: { $in: ["draft", "quoted"] } }),
    payments
      .find({ businessId, direction: "in", unallocatedAmount: { $gt: 0 } })
      .project({ unallocatedAmount: 1 })
      .toArray(),
  ]);
  const advancesHeld = advanceRows.reduce(
    (sum, row) => sum + (row.unallocatedAmount ?? 0),
    0,
  );
  const recognized = register.rows.filter((row) => !row.isAdjustment).length;
  const creditNotes = register.rows.filter((row) => row.isAdjustment).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Compliance · Sales register
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Bikri Bivaran <span className="font-np text-[18px] font-bold text-ink-500">बिक्री विवरण</span>
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            Every finalized invoice from POS, orders, services, repairs, projects and production ·{" "}
            {formatDate(range.from)} – {formatDate(range.to)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <PrintButton label="Print / PDF" />
          <Link href={csvHref} className="rounded-xl border border-line bg-white px-3.5 py-2 text-[11px] font-bold text-ink-600 hover:text-ink-900">
            CSV
          </Link>
          <Link href={`${csvHref}&format=xls`} className="rounded-xl border border-line bg-white px-3.5 py-2 text-[11px] font-bold text-ink-600 hover:text-ink-900">
            Excel
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 print:hidden">
        {PRESETS.map((entry) => (
          <Link
            key={entry.key}
            href={`/business/${businessId}/bikri-bivaran?period=${entry.key}`}
            className={`rounded-lg px-2.5 py-1.5 text-[10px] font-extrabold ${
              period === entry.key
                ? "bg-ink-950 text-white"
                : "border border-line bg-white text-ink-500 hover:text-ink-900"
            }`}
          >
            {entry.label}
          </Link>
        ))}
        <form className="ml-auto flex flex-wrap items-end gap-1.5" action={`/business/${businessId}/bikri-bivaran`}>
          <input name="from" type="date" defaultValue={range.fromInput} aria-label="From" className="h-8 rounded-lg border border-line bg-white px-2 text-[10.5px] font-semibold text-ink-700" />
          <input name="to" type="date" defaultValue={range.toInput} aria-label="To" className="h-8 rounded-lg border border-line bg-white px-2 text-[10.5px] font-semibold text-ink-700" />
          <button type="submit" className="h-8 rounded-lg bg-ink-950 px-3 text-[10px] font-extrabold text-white hover:bg-ink-800">
            Custom
          </button>
        </form>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Taxable sales" value={formatPaisa(register.totals.taxable)} hint="VAT-bearing value" icon="receipt" />
        <StatCard label="Exempt sales" value={formatPaisa(register.totals.exempt)} hint="No VAT, not zero-rated" icon="file" tone="gold" />
        <StatCard label="Zero-rated" value={formatPaisa(register.totals.zeroRated)} hint="0% with zero-rated class" icon="file" tone="sky" />
        <StatCard label="Output VAT" value={formatPaisa(register.totals.vat)} hint="On the register" icon="shield" tone="violet" />
      </div>

      <div className="grid gap-2 rounded-2xl border border-line bg-white p-3 sm:grid-cols-4">
        {[
          ["Recognized sales", `${recognized} invoice${recognized === 1 ? "" : "s"}`],
          ["Credit notes / adjustments", `${creditNotes}`],
          ["Quotations (not taxable)", `${quotationCount}`],
          ["Advances held (not revenue)", formatPaisa(advancesHeld)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-sand-50 px-3 py-2">
            <p className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-ink-400">{label}</p>
            <p className="mt-1 text-[12px] font-extrabold text-ink-900">{value}</p>
          </div>
        ))}
      </div>

      <SectionCard
        title="Sales register"
        description="Voided invoices appear as a matching negative credit-note adjustment."
        action={<Badge tone="neutral">{register.rows.length} rows</Badge>}
      >
        {register.rows.length === 0 ? (
          <EmptyState icon="receipt" title="No sales in this period" body="Post an invoice or pick a wider period." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-[10.5px]">
              <thead>
                <tr className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                  <th className="pb-2">Date</th>
                  <th className="pb-2">Customer / PAN</th>
                  <th className="pb-2">Invoice</th>
                  <th className="pb-2">Type</th>
                  <th className="pb-2 text-right">Taxable</th>
                  <th className="pb-2 text-right">Exempt</th>
                  <th className="pb-2 text-right">Zero-rated</th>
                  <th className="pb-2 text-right">VAT</th>
                  <th className="pb-2 text-right">Total</th>
                  <th className="pb-2">Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {register.rows.map((row, index) => (
                  <tr key={`${row._id}-${index}`} className={row.isAdjustment ? "text-red-600" : ""}>
                    <td className="py-2 pr-2 font-semibold text-ink-500">{formatDate(row.date)}</td>
                    <td className="py-2 pr-2">
                      <p className="font-bold text-ink-900">{row.customerName}</p>
                      <p className="font-mono text-[8.5px] text-ink-400">{row.customerPan || "PAN not recorded"}</p>
                    </td>
                    <td className="py-2 pr-2 font-mono text-[9px] text-ink-600">{row.invoiceNumber}</td>
                    <td className="py-2 pr-2">
                      <span className="rounded-md bg-sand-100 px-1.5 py-0.5 text-[8px] font-bold text-ink-500">
                        {row.invoiceType === "vat_invoice" ? "VAT" : "PAN"}
                      </span>
                    </td>
                    <td className="py-2 text-right font-semibold text-ink-700">{formatPaisa(row.taxable)}</td>
                    <td className="py-2 text-right font-semibold text-ink-500">{formatPaisa(row.exempt)}</td>
                    <td className="py-2 text-right font-semibold text-ink-500">{formatPaisa(row.zeroRated)}</td>
                    <td className="py-2 text-right font-semibold text-ink-700">{formatPaisa(row.vat)}</td>
                    <td className="py-2 text-right font-extrabold text-ink-900">{formatPaisa(row.total)}</td>
                    <td className="py-2">
                      {row.isAdjustment && <Badge tone="red">Credit note</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-line text-[10.5px] font-extrabold text-ink-900">
                  <td className="pt-2" colSpan={4}>Total</td>
                  <td className="pt-2 text-right">{formatPaisa(register.totals.taxable)}</td>
                  <td className="pt-2 text-right">{formatPaisa(register.totals.exempt)}</td>
                  <td className="pt-2 text-right">{formatPaisa(register.totals.zeroRated)}</td>
                  <td className="pt-2 text-right">{formatPaisa(register.totals.vat)}</td>
                  <td className="pt-2 text-right">{formatPaisa(register.totals.total)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </SectionCard>

      <p className="text-[9px] leading-relaxed text-ink-400">
        This layout is a working draft, not a certified IRD format. Zero-rated
        versus exempt depends on each item&apos;s recorded tax class; verify the
        statutory layout before filing.
      </p>
    </div>
  );
}
