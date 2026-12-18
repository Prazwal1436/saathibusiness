import { Suspense } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";
import {
  applyAdvanceAction,
  refundAdvanceAction,
} from "@/server/actions/payments";

export default function AdvancesPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Advances params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Advances({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  await requireBusinessAccess(businessId);

  const { payments, rentals, sales } = await collections();
  const [paymentDocs, liveRentals, openSales] = await Promise.all([
    payments.find({ businessId }).sort({ date: -1 }).limit(300).toArray(),
    rentals
      .find({ businessId, status: { $in: ["reserved", "out", "late"] }, deposit: { $gt: 0 } })
      .sort({ startDate: 1 })
      .limit(100)
      .toArray(),
    sales
      .find({ businessId, status: "posted", $expr: { $lt: ["$paidAmount", "$total"] } })
      .sort({ date: -1 })
      .limit(100)
      .toArray(),
  ]);

  const advanceDocs = paymentDocs.filter(
    (doc) => doc.direction === "in" && (doc.unallocatedAmount ?? 0) > 0,
  );
  const supplierAdvanceDocs = paymentDocs.filter(
    (doc) =>
      doc.direction === "out" &&
      doc.kind !== "expense" &&
      (doc.allocations ?? []).length === 0,
  );
  const invoicePaymentDocs = paymentDocs.filter(
    (doc) => (doc.allocations ?? []).length > 0,
  );

  const customerAdvanceTotal = advanceDocs.reduce(
    (sum, doc) => sum + (doc.unallocatedAmount ?? 0),
    0,
  );
  const supplierAdvanceTotal = supplierAdvanceDocs.reduce(
    (sum, doc) => sum + doc.amount,
    0,
  );
  const depositsHeld = liveRentals.reduce((sum, doc) => sum + doc.deposit, 0);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Advances
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Advances &amp; deposits
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Money held before delivery, kept distinct from invoice payments and
          revenue. Refundable deposits are returned when the item comes back.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Customer advances" value={formatPaisa(customerAdvanceTotal)} hint="Held as credit" icon="wallet" />
        <StatCard label="Rental deposits" value={formatPaisa(depositsHeld)} hint="Refundable liability" icon="calendar" tone="gold" />
        <StatCard label="Supplier advances" value={formatPaisa(supplierAdvanceTotal)} hint="Paid ahead of bills" icon="truck" tone="sky" />
        <StatCard label="Invoice-linked payments" value={invoicePaymentDocs.length} hint="Allocated to bills" icon="receipt" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4">
          <SectionCard title="Customer advances" description="Unallocated credit from receipts.">
            {advanceDocs.length === 0 ? (
              <EmptyState icon="wallet" title="No customer advances" body="Overpayments and prepayments appear here." />
            ) : (
              <ul className="divide-y divide-line/70">
                {advanceDocs.map((doc) => (
                  <li key={doc._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">
                        {doc.partyName} · <span className="font-mono text-[9px] text-ink-400">{doc.number ?? "old"}</span>
                      </p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {formatDate(doc.date)} · {doc.method}
                      </p>
                    </div>
                    <span className="text-[10.5px] font-extrabold text-brand-700">
                      {formatPaisa(doc.unallocatedAmount ?? 0)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Refundable deposits" description="Held until the rental is returned and settled.">
            {liveRentals.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No deposits currently held.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {liveRentals.map((doc) => (
                  <li key={doc._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">
                        {doc.itemName} · {doc.customerName}
                      </p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {doc.rentalNumber} · {formatDate(doc.startDate)} → {formatDate(doc.endDate)} · {doc.status}
                      </p>
                    </div>
                    <Badge tone="amber">held {formatPaisa(doc.deposit)}</Badge>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[9px] leading-relaxed text-ink-400">
              Deposits are settled on the Rentals page when the item is returned
              (refund plus any late or damage charges).
            </p>
          </SectionCard>

          <SectionCard title="Supplier advances" description="Paid to suppliers before a bill was allocated.">
            {supplierAdvanceDocs.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No supplier advances.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {supplierAdvanceDocs.map((doc) => (
                  <li key={doc._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">
                        {doc.partyName} · <span className="font-mono text-[9px] text-ink-400">{doc.number ?? "old"}</span>
                      </p>
                      <p className="text-[8.5px] font-semibold text-ink-400">{formatDate(doc.date)} · {doc.method}</p>
                    </div>
                    <span className="text-[10.5px] font-extrabold text-ink-800">{formatPaisa(doc.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[9px] leading-relaxed text-ink-400">
              Apply these against supplier bills from the supplier&apos;s Khata page.
            </p>
          </SectionCard>
        </div>

        <div className="space-y-4">
          {advanceDocs.length > 0 && openSales.length > 0 && (
            <SectionCard title="Apply an advance" description="Move held credit onto an open invoice. No cash moves.">
              <ActionForm action={applyAdvanceAction} submitLabel="Apply advance" pendingLabel="Applying…">
                <input type="hidden" name="businessId" value={businessId} />
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Advance</span>
                  <select name="paymentId" required className={inputClass}>
                    {advanceDocs.map((doc) => (
                      <option key={doc._id} value={doc._id}>
                        {doc.partyName} · {formatPaisa(doc.unallocatedAmount ?? 0)} · {doc.number ?? "old"}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Invoice</span>
                  <select name="saleId" required className={inputClass}>
                    {openSales.map((sale) => (
                      <option key={sale._id} value={sale._id}>
                        {sale.invoiceNumber} · {sale.customerName} · {formatPaisa(sale.total - sale.paidAmount)} due
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Amount</span>
                  <input name="amount" type="number" min="0.01" step="0.01" required className={inputClass} />
                </label>
              </ActionForm>
            </SectionCard>
          )}

          {advanceDocs.length > 0 && (
            <SectionCard title="Refund an advance" description="Returns held credit to the customer and posts the reversal.">
              <ActionForm action={refundAdvanceAction} submitLabel="Post refund" pendingLabel="Posting…">
                <input type="hidden" name="businessId" value={businessId} />
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Advance</span>
                  <select name="paymentId" required className={inputClass}>
                    {advanceDocs.map((doc) => (
                      <option key={doc._id} value={doc._id}>
                        {doc.partyName} · {formatPaisa(doc.unallocatedAmount ?? 0)} · {doc.number ?? "old"}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Amount</span>
                    <input name="amount" type="number" min="0.01" step="0.01" required className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Refunded by</span>
                    <select name="method" defaultValue="cash" className={inputClass}>
                      <option value="cash">Cash</option>
                      <option value="bank">Bank</option>
                      <option value="qr">QR</option>
                      <option value="wallet">Wallet</option>
                      <option value="fonepay">Fonepay</option>
                    </select>
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Note</span>
                  <input name="note" maxLength={200} className={inputClass} />
                </label>
              </ActionForm>
            </SectionCard>
          )}

          <SectionCard title="Recognition and tax timing">
            <p className="text-[9.5px] leading-relaxed text-ink-500">
              Advances and refundable deposits are liabilities, not revenue. When
              an advance is applied to an invoice, it moves from Advances to
              Receivables; the invoice already recognized the revenue and VAT.
              Deposits become revenue only when forfeited (late fees or damage).
              Any specific tax timing must follow the verified rules your
              accountant maintains under Tax rules.
            </p>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
