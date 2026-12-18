import { Suspense } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/admin/ActionForm";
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
import { canOverride, requireBusinessAccess } from "@/server/auth";
import { withholdTdsAction } from "@/server/actions/purchases";
import { getPurchaseRegister } from "@/server/purchase-register";

export default function KharidBivaranPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <KharidBivaran params={params} searchParams={searchParams} />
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

const cellInput =
  "h-8 w-full rounded-lg border border-line bg-white px-2 text-[10px] font-semibold text-ink-950 focus:border-brand-400 focus:outline-none";

async function KharidBivaran({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  const { businessId } = await params;
  const { period, from, to } = await searchParams;
  const { business, membership } = await requireBusinessAccess(businessId);
  const canManage = canOverride(membership);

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

  const [register, unresolved] = await Promise.all([
    getPurchaseRegister(businessId, range),
    (async () => {
      const { missingBillCases } = await collections();
      return missingBillCases
        .find({ businessId, status: { $nin: ["resolved"] } })
        .sort({ createdAt: -1 })
        .limit(50)
        .toArray();
    })(),
  ]);

  const csvHref = `/api/reports/kharid-bivaran?businessId=${businessId}&from=${range.fromInput}&to=${range.toInput}`;
  const xlsHref = `${csvHref}&format=xls`;

  const { payments } = await collections();
  const supplierPaymentRows = await payments
    .find({ businessId, direction: "out", number: { $exists: true } })
    .project({ amount: 1, allocations: 1 })
    .toArray();
  const supplierAdvances = supplierPaymentRows
    .filter((row) => (row.allocations ?? []).length === 0)
    .reduce((sum, row) => sum + row.amount, 0);
  const recognizedBills = register.rows.filter((row) => !row.isReturn).length;
  const returns = register.rows.filter((row) => row.isReturn).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Compliance · Purchase register
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Kharid Bivaran <span className="font-np text-[18px] font-bold text-ink-500">खरिद विवरण</span>
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            Generated from recorded purchase invoices and authorized returns ·{" "}
            {formatDate(range.from)} – {formatDate(range.to)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <PrintButton label="Print / PDF" />
          <Link href={csvHref} className="rounded-xl border border-line bg-white px-3.5 py-2 text-[11px] font-bold text-ink-600 hover:text-ink-900">
            CSV
          </Link>
          <Link href={xlsHref} className="rounded-xl border border-line bg-white px-3.5 py-2 text-[11px] font-bold text-ink-600 hover:text-ink-900">
            Excel
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 print:hidden">
        {PRESETS.map((entry) => (
          <Link
            key={entry.key}
            href={`/business/${businessId}/kharid-bivaran?period=${entry.key}`}
            className={`rounded-lg px-2.5 py-1.5 text-[10px] font-extrabold ${
              period === entry.key
                ? "bg-ink-950 text-white"
                : "border border-line bg-white text-ink-500 hover:text-ink-900"
            }`}
          >
            {entry.label}
          </Link>
        ))}
        <form className="ml-auto flex flex-wrap items-end gap-1.5" action={`/business/${businessId}/kharid-bivaran`}>
          <input name="from" type="date" defaultValue={range.fromInput} aria-label="From" className="h-8 rounded-lg border border-line bg-white px-2 text-[10.5px] font-semibold text-ink-700" />
          <input name="to" type="date" defaultValue={range.toInput} aria-label="To" className="h-8 rounded-lg border border-line bg-white px-2 text-[10.5px] font-semibold text-ink-700" />
          <button type="submit" className="h-8 rounded-lg bg-ink-950 px-3 text-[10px] font-extrabold text-white hover:bg-ink-800">
            Custom
          </button>
        </form>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Taxable purchases" value={formatPaisa(register.totals.taxable)} hint="VAT-bearing value" icon="truck" />
        <StatMapExempt value={register.totals.exempt} />
        <StatCard label="Input VAT" value={formatPaisa(register.totals.eligibleVat)} hint="Eligible evidence only" icon="file" tone="sky" />
        <StatCard label="TDS withheld" value={formatPaisa(register.totals.tds)} hint="Recorded on bills" icon="shield" tone="violet" />
      </div>

      <div className="grid gap-2 rounded-2xl border border-line bg-white p-3 sm:grid-cols-4">
        {[
          ["Recognized bills", `${recognizedBills}`],
          ["Returns / adjustments", `${returns}`],
          ["Unresolved historical goods", `${unresolved.length}`],
          ["Supplier advances (unallocated)", formatPaisa(supplierAdvances)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-sand-50 px-3 py-2">
            <p className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-ink-400">{label}</p>
            <p className="mt-1 text-[12px] font-extrabold text-ink-900">{value}</p>
          </div>
        ))}
      </div>

      <SectionCard
        title="Purchase register"
        description="Returns are negative adjustments. VAT marked not claimable is excluded from eligible input VAT."
        action={<Badge tone="neutral">{register.rows.length} rows</Badge>}
      >
        {register.rows.length === 0 ? (
          <EmptyState
            icon="truck"
            title="No purchases in this period"
            body="Record supplier bills or pick a wider period."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[940px] text-left text-[10.5px]">
              <thead>
                <tr className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                  <th className="pb-2">Date</th>
                  <th className="pb-2">Supplier / PAN</th>
                  <th className="pb-2">Invoice</th>
                  <th className="pb-2">Inv. date</th>
                  <th className="pb-2">Goods</th>
                  <th className="pb-2 text-right">Taxable</th>
                  <th className="pb-2 text-right">Exempt</th>
                  <th className="pb-2 text-right">VAT</th>
                  <th className="pb-2 text-right">Total</th>
                  <th className="pb-2">Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {register.rows.map((row) => (
                  <tr key={row._id} className={row.isReturn ? "text-red-600" : ""}>
                    <td className="py-2 pr-2 font-semibold text-ink-500">{formatDate(row.date)}</td>
                    <td className="py-2 pr-2">
                      <p className="font-bold text-ink-900">{row.supplierName}</p>
                      <p className="font-mono text-[8.5px] text-ink-400">{row.supplierPan || "PAN not recorded"}</p>
                    </td>
                    <td className="py-2 pr-2 font-mono text-[9px] text-ink-600">{row.invoiceNumber}</td>
                    <td className="py-2 pr-2 font-semibold text-ink-500">{formatDate(row.invoiceDate)}</td>
                    <td className="py-2 pr-2">
                      <span className="rounded-md bg-sand-100 px-1.5 py-0.5 text-[8px] font-bold text-ink-500">
                        {row.goodsType}
                      </span>
                    </td>
                    <td className="py-2 text-right font-semibold text-ink-700">{formatPaisa(row.taxable)}</td>
                    <td className="py-2 text-right font-semibold text-ink-500">{formatPaisa(row.exempt)}</td>
                    <td className="py-2 text-right font-semibold text-ink-700">{formatPaisa(row.vat)}</td>
                    <td className="py-2 text-right font-extrabold text-ink-900">{formatPaisa(row.total)}</td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-1">
                        {row.isReturn && <Badge tone="red">Return</Badge>}
                        {row.capitalGoods && <Badge tone="violet">Capital</Badge>}
                        {!row.eligible && <Badge tone="amber">VAT n/c</Badge>}
                        {row.tdsPosted && <Badge tone="sky">TDS</Badge>}
                        {!row.tdsPosted && !row.isReturn && canManage && (
                          <details className="w-full">
                            <summary className="cursor-pointer text-[8.5px] font-extrabold text-brand-700">TDS</summary>
                            <ActionForm action={withholdTdsAction} submitLabel="Withhold" className="mt-1 space-y-1" submitClassName="!px-2 !py-1 !text-[8px]">
                              <input type="hidden" name="businessId" value={businessId} />
                              <input type="hidden" name="purchaseId" value={row._id} />
                              <input name="tdsRate" type="number" min="0" max="100" step="0.001" placeholder="Rate %" aria-label="TDS rate" className={cellInput} />
                              <input name="tdsSection" maxLength={30} placeholder="Section" aria-label="TDS section" className={cellInput} />
                            </ActionForm>
                          </details>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-line text-[10.5px] font-extrabold text-ink-900">
                  <td className="pt-2" colSpan={5}>Total</td>
                  <td className="pt-2 text-right">{formatPaisa(register.totals.taxable)}</td>
                  <td className="pt-2 text-right">{formatPaisa(register.totals.exempt)}</td>
                  <td className="pt-2 text-right">{formatPaisa(register.totals.vat)}</td>
                  <td className="pt-2 text-right">{formatPaisa(register.totals.total)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Unresolved historical purchases"
        description="Memo only: goods without valid bills stay here, never as invented purchase rows."
      >
        {unresolved.length === 0 ? (
          <p className="text-[10.5px] text-ink-400">No unresolved cases. Documented bills and authorized returns are all in the register.</p>
        ) : (
          <ul className="divide-y divide-line/70">
            {unresolved.map((entry) => (
              <li key={entry._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[10.5px] font-bold text-ink-800">
                    {entry.productName} · {entry.reference}
                  </p>
                  <p className="text-[8.5px] font-semibold text-ink-400">
                    {entry.supplierName || "Unknown supplier"} · {entry.qty} units · approx{" "}
                    {formatPaisa(Math.round(entry.qty * entry.estimatedUnitCost))}
                  </p>
                </div>
                <Badge tone="amber">{entry.status.replace(/_/g, " ")}</Badge>
              </li>
            ))}
          </ul>
        )}
        <Link href={`/business/${businessId}/missing-bills`} className="mt-3 inline-flex text-[10px] font-extrabold text-brand-700">
          Open documentation recovery →
        </Link>
      </SectionCard>

      <p className="text-[9px] leading-relaxed text-ink-400">
        This layout is a working draft, not a certified IRD format. The statutory
        layout must be verified against current IRD requirements before filing.
      </p>
    </div>
  );
}

function StatMapExempt({ value }: { value: number }) {
  return (
    <StatCard
      label="Exempt purchases"
      value={formatPaisa(value)}
      hint="No VAT charged"
      icon="file"
      tone="gold"
    />
  );
}
