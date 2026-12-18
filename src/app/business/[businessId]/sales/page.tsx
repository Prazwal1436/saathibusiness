import { Suspense } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard, statusBadge } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate, formatDateTime } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { canPostDocuments, requireBusinessAccess } from "@/server/auth";
import { closeShiftAction, openShiftAction } from "@/server/actions/shifts";
import { getOpenShift, listShifts } from "@/server/shifts";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

export default function SalesPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Sales params={params} />
    </Suspense>
  );
}

async function Sales({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { user, membership } = await requireBusinessAccess(businessId);

  const { branches, sales } = await collections();
  const [docs, branchDocs, openShift, recentShifts] = await Promise.all([
    sales.find({ businessId }).sort({ date: -1 }).limit(100).toArray(),
    branches
      .find({ businessId, status: "active" })
      .sort({ isMain: -1, name: 1 })
      .toArray(),
    getOpenShift(businessId, user._id),
    listShifts(businessId, 8),
  ]);
  const canRunShift = canPostDocuments(membership);

  const posted = docs.filter((doc) => doc.status === "posted");
  const total = posted.reduce((sum, doc) => sum + doc.total, 0);
  const due = posted.reduce((sum, doc) => sum + (doc.total - doc.paidAmount), 0);
  const outputVat = posted.reduce((sum, doc) => sum + doc.taxAmount, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Sales
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Sales & invoices
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            POS billing with immutable invoice numbers, stock-out and double-entry posting.
          </p>
        </div>
        <Link
          href={`/business/${businessId}/sales/new`}
          className="inline-flex items-center gap-1.5 rounded-xl bg-ink-950 px-4 py-2.5 text-[11.5px] font-extrabold text-white hover:bg-ink-800"
        >
          <Icon name="plus" size={13} />
          New sale
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Sales" value={formatPaisa(total)} hint={`${posted.length} posted invoices`} icon="receipt" />
        <StatCard label="Unpaid" value={formatPaisa(due)} hint="Customer receivable" icon="wallet" tone="gold" />
        <StatCard label="Output VAT" value={formatPaisa(outputVat)} hint="Tax on posted sales" icon="file" tone="sky" />
      </div>

      <SectionCard
        title="Cashier shift"
        description="Open the drawer with a float, then close it by counting the cash. Expected cash is derived from the ledger."
      >
        {openShift ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl bg-sand-50 p-3.5 text-[11px]">
              <p className="font-extrabold text-ink-900">
                Open since {formatDateTime(openShift.openedAt)}
              </p>
              <p className="mt-1 text-ink-500">
                Cashier: {openShift.cashierName} · float {formatPaisa(openShift.openingFloat)}
              </p>
              <p className="mt-1.5 text-[9.5px] leading-relaxed text-ink-400">
                Expected cash comes from cash-account movements during this
                shift: sales, refunds, payments and voids. Count the drawer
                and enter the total.
              </p>
            </div>
            <ActionForm action={closeShiftAction} submitLabel="Close shift" pendingLabel="Closing…">
              <input type="hidden" name="businessId" value={businessId} />
              <input type="hidden" name="shiftId" value={openShift._id} />
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Counted cash (NPR)</span>
                <input name="countedCash" type="number" min="0" step="0.01" required className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                <input name="notes" maxLength={300} placeholder="Denominations, discrepancies…" className={inputClass} />
              </label>
            </ActionForm>
          </div>
        ) : canRunShift ? (
          <ActionForm action={openShiftAction} submitLabel="Open shift" pendingLabel="Opening…">
            <input type="hidden" name="businessId" value={businessId} />
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Branch / warehouse</span>
                <select name="branchId" defaultValue={branchDocs[0]?._id ?? ""} className={inputClass}>
                  {branchDocs.map((branch) => (
                    <option key={branch._id} value={branch._id}>
                      {branch.name}{branch.kind === "warehouse" ? " (warehouse)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Opening float (NPR)</span>
                <input name="openingFloat" type="number" min="0" step="0.01" defaultValue="0" className={inputClass} />
              </label>
            </div>
          </ActionForm>
        ) : (
          <p className="text-[10.5px] leading-relaxed text-ink-400">
            Your role cannot run a cashier shift. Ask the owner for Sales access.
          </p>
        )}

        {recentShifts.length > 0 && (
          <div className="mt-4 border-t border-line pt-3">
            <p className="mb-2 text-[9px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
              Recent shifts
            </p>
            <ul className="divide-y divide-line/70">
              {recentShifts.map((shift) => (
                <li key={shift._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[10.5px] font-bold text-ink-800">
                      {shift.cashierName} · {formatDateTime(shift.openedAt)}
                    </p>
                    <p className="text-[8.5px] font-semibold text-ink-400">
                      {shift.status === "open"
                        ? "Open drawer"
                        : `Counted ${formatPaisa(shift.countedCash ?? 0)} · expected ${formatPaisa(shift.expectedCash ?? 0)}`}
                    </p>
                  </div>
                  {shift.status === "open" ? (
                    <Badge tone="sky">Open</Badge>
                  ) : (
                    <Badge
                      tone={
                        (shift.variance ?? 0) === 0
                          ? "brand"
                          : (shift.variance ?? 0) > 0
                            ? "amber"
                            : "red"
                      }
                    >
                      {(shift.variance ?? 0) === 0
                        ? "Matched"
                        : `${(shift.variance ?? 0) > 0 ? "Over" : "Short"} ${formatPaisa(Math.abs(shift.variance ?? 0))}`}
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Invoice register" description="Newest first, last 100 invoices.">
        {docs.length === 0 ? (
          <EmptyState
            icon="receipt"
            title="No sales yet"
            body="Create your first invoice from the sales screen. Stock and accounting update in the same post."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[11px]">
              <thead>
                <tr className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                  <th className="pb-2">Invoice</th>
                  <th className="pb-2">Date</th>
                  <th className="pb-2">Customer</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2 text-right">VAT</th>
                  <th className="pb-2 text-right">Total</th>
                  <th className="pb-2 text-right">Due</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {docs.map((sale) => (
                  <tr key={sale._id} className={sale.status === "void" ? "opacity-50" : ""}>
                    <td className="py-2.5 pr-2 font-mono text-[9.5px] font-bold text-ink-700">{sale.invoiceNumber}</td>
                    <td className="py-2.5 pr-2 font-semibold text-ink-500">{formatDate(sale.date)}</td>
                    <td className="py-2.5 pr-2 font-bold text-ink-900">{sale.customerName}</td>
                    <td className="py-2.5 pr-2">
                      {sale.status === "void" ? <Badge tone="red">Void</Badge> : statusBadge("active")}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-ink-600">{formatPaisa(sale.taxAmount)}</td>
                    <td className="py-2.5 text-right font-extrabold text-ink-900">{formatPaisa(sale.total)}</td>
                    <td className="py-2.5 text-right font-semibold text-ink-600">
                      {sale.total - sale.paidAmount > 0 ? formatPaisa(sale.total - sale.paidAmount) : "—"}
                    </td>
                    <td className="py-2.5 text-right">
                      <Link
                        href={`/business/${businessId}/sales/${sale._id}`}
                        className="text-[10px] font-bold text-brand-700 hover:text-brand-800"
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
