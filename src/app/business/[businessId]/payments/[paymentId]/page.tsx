import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { SectionCard } from "@/components/admin/Ui";
import { PrintButton } from "@/components/business/PrintButton";
import { collections } from "@/lib/collections";
import { formatDate, formatDateTime, titleCase } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { canManageFinance, requireBusinessAccess } from "@/server/auth";
import {
  applyAdvanceAction,
  reconcilePaymentAction,
} from "@/server/actions/payments";

export default function PaymentReceiptPage({
  params,
}: {
  params: Promise<{ businessId: string; paymentId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Receipt params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Receipt({
  params,
}: {
  params: Promise<{ businessId: string; paymentId: string }>;
}) {
  const { businessId, paymentId } = await params;
  const { business, membership } = await requireBusinessAccess(businessId);

  const { payments, sales } = await collections();
  const payment = await payments.findOne({ _id: paymentId, businessId });
  if (!payment) notFound();

  const canEdit = canManageFinance(membership);
  const unallocated = payment.unallocatedAmount ?? 0;
  const openSales =
    unallocated > 0 && payment.partyId
      ? await sales
          .find({
            businessId,
            customerId: payment.partyId,
            status: "posted",
            $expr: { $lt: ["$paidAmount", "$total"] },
          })
          .sort({ date: -1 })
          .limit(50)
          .toArray()
      : [];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Payment receipt
          </p>
          <h1 className="mt-2 text-[24px] font-extrabold tracking-[-0.035em] text-ink-950">
            {payment.number ?? payment._id}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <PrintButton label="Print / save PDF" />
          <Link
            href={`/business/${businessId}/payments`}
            className="rounded-xl border border-line bg-white px-3.5 py-2 text-[11px] font-bold text-ink-500 hover:text-ink-900"
          >
            Register
          </Link>
        </div>
      </div>

      <article className="rounded-2xl border border-line bg-white p-5 shadow-card sm:p-7 print:border-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-[16px] font-extrabold tracking-[-0.03em] text-ink-950">
              {business.name}
            </p>
            <p className="mt-1 text-[10.5px] font-semibold text-ink-400">
              {business.address || "Nepal"}
              {business.pan ? ` · PAN/VAT ${business.pan}` : ""}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[9px] font-extrabold uppercase tracking-[0.16em] text-brand-600">
              {payment.direction === "in" ? "Received" : "Paid"}
            </p>
            <p className="mt-1 font-mono text-[12px] font-bold text-ink-900">
              {payment.number ?? "Unnumbered"}
            </p>
            <p className="text-[10px] font-semibold text-ink-400">
              {formatDate(payment.date)}
            </p>
          </div>
        </header>

        <div className="grid gap-4 border-b border-line py-4 sm:grid-cols-2">
          <div>
            <p className="text-[8.5px] font-extrabold uppercase tracking-[0.12em] text-ink-400">
              {payment.direction === "in" ? "Received from" : "Paid to"}
            </p>
            <p className="mt-1 text-[12px] font-bold text-ink-900">{payment.partyName}</p>
            <p className="mt-0.5 text-[10px] font-semibold capitalize text-ink-400">
              {payment.kind ?? payment.direction} · {payment.method}
              {payment.providerReference
                ? ` · ref ${payment.providerReference}`
                : ""}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="text-[8.5px] font-extrabold uppercase tracking-[0.12em] text-ink-400">
              Amount
            </p>
            <p className="mt-1 text-[22px] font-extrabold tracking-[-0.03em] text-ink-950 tabular">
              {formatPaisa(payment.amount)}
            </p>
          </div>
        </div>

        <div className="py-4">
          <p className="mb-2 text-[8.5px] font-extrabold uppercase tracking-[0.12em] text-ink-400">
            Allocated against
          </p>
          {payment.allocations && payment.allocations.length > 0 ? (
            <table className="w-full text-left text-[11px]">
              <thead>
                <tr className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                  <th className="pb-1.5">Type</th>
                  <th className="pb-1.5">Reference</th>
                  <th className="pb-1.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {payment.allocations.map((allocation, index) => (
                  <tr key={`${allocation.targetId}-${index}`}>
                    <td className="py-1.5 font-semibold capitalize text-ink-600">
                      {titleCase(allocation.targetType)}
                    </td>
                    <td className="py-1.5 font-bold text-ink-800">
                      {allocation.targetNumber || allocation.targetId || "—"}
                    </td>
                    <td className="py-1.5 text-right font-extrabold text-ink-900">
                      {formatPaisa(allocation.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-[10.5px] text-ink-400">Nothing allocated.</p>
          )}

          {unallocated > 0 && (
            <p className="mt-3 rounded-xl bg-sand-50 px-3 py-2.5 text-[10px] font-semibold text-ink-500">
              {formatPaisa(unallocated)} is held as customer credit (advance) and
              can be applied to a future invoice.
            </p>
          )}
        </div>

        {payment.note && (
          <p className="rounded-xl bg-sand-50 px-3 py-2.5 text-[10px] text-ink-500">
            {payment.note}
          </p>
        )}

        <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[9px] font-semibold text-ink-400">
          <span>
            {payment.reconciledAt
              ? `Reconciled ${formatDateTime(payment.reconciledAt)}${payment.reconciliationNote ? ` · ${payment.reconciliationNote}` : ""}`
              : "Not reconciled against a statement yet."}
          </span>
          <span>Recorded {formatDateTime(payment.createdAt)}</span>
        </footer>
      </article>

      {canEdit && !payment.reconciledAt && (
        <SectionCard
          title="Reconcile this payment"
          description="Confirm it matches the bank, wallet or cash statement."
        >
          <ActionForm action={reconcilePaymentAction} submitLabel="Mark reconciled" pendingLabel="Saving…">
            <input type="hidden" name="businessId" value={businessId} />
            <input type="hidden" name="paymentId" value={payment._id} />
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Reconciliation note</span>
              <input name="note" maxLength={200} placeholder="Matched bank statement line 42" className={inputClass} />
            </label>
          </ActionForm>
        </SectionCard>
      )}

      {canEdit && unallocated > 0 && openSales.length > 0 && (
        <SectionCard
          title="Apply held advance"
          description="Move part of this customer credit onto one of their open invoices."
        >
          <ActionForm action={applyAdvanceAction} submitLabel="Apply advance" pendingLabel="Applying…">
            <input type="hidden" name="businessId" value={businessId} />
            <input type="hidden" name="paymentId" value={payment._id} />
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Invoice</span>
              <select name="saleId" required className={inputClass}>
                {openSales.map((sale) => (
                  <option key={sale._id} value={sale._id}>
                    {sale.invoiceNumber} · {formatPaisa(sale.total - sale.paidAmount)} due
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Amount (NPR)</span>
              <input
                name="amount"
                type="number"
                min="0.01"
                step="0.01"
                defaultValue={(unallocated / 100).toFixed(2)}
                className={inputClass}
              />
            </label>
          </ActionForm>
        </SectionCard>
      )}
    </div>
  );
}
