import { Suspense } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";
import { returnPurchaseAction } from "@/server/actions/purchases";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

export default function PurchasesPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ posted?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Purchases params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Purchases({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ posted?: string }>;
}) {
  const { businessId } = await params;
  const { posted } = await searchParams;
  await requireBusinessAccess(businessId);

  const { purchases } = await collections();
  const docs = await purchases
    .find({ businessId })
    .sort({ date: -1 })
    .limit(100)
    .toArray();

  const total = docs.reduce(
    (sum, doc) => sum + (doc.kind === "return" ? -doc.total : doc.total),
    0,
  );
  const unpaid = docs
    .filter((doc) => doc.kind !== "return")
    .reduce((sum, doc) => sum + (doc.total - doc.paidAmount), 0);
  const inputVat = docs.reduce(
    (sum, doc) => sum + (doc.kind === "return" ? -doc.taxAmount : doc.taxAmount),
    0,
  );
  const returnable = docs.filter((doc) => doc.kind !== "return");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Purchases
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Purchase book
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            Goods received, supplier payables and input VAT. Every post writes stock and a balanced journal.
          </p>
        </div>
        <Link
          href={`/business/${businessId}/purchases/new`}
          className="inline-flex items-center gap-1.5 rounded-xl bg-ink-950 px-4 py-2.5 text-[11.5px] font-extrabold text-white hover:bg-ink-800"
        >
          <Icon name="plus" size={13} />
          New purchase
        </Link>
      </div>

      {posted && (
        <div className="flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-[11.5px] font-semibold text-brand-800">
          <Icon name="check-circle" size={14} />
          Purchase posted. Stock, payable and VAT were updated together.
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Purchases" value={formatPaisa(total)} hint={`${docs.length} bills recorded`} icon="truck" />
        <StatCard label="Unpaid" value={formatPaisa(unpaid)} hint="Supplier payable" icon="wallet" tone="gold" />
        <StatCard label="Input VAT" value={formatPaisa(inputVat)} hint="Eligible only with evidence" icon="file" tone="sky" />
      </div>

      <SectionCard title="Purchase register" description="Newest first, last 100 bills.">
        {docs.length === 0 ? (
          <EmptyState
            icon="truck"
            title="No purchases yet"
            body="Record your first supplier bill to bring stock in and track what you owe."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-[11px]">
              <thead>
                <tr className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                  <th className="pb-2">Date</th>
                  <th className="pb-2">Supplier</th>
                  <th className="pb-2">Invoice</th>
                  <th className="pb-2 text-right">Tax</th>
                  <th className="pb-2 text-right">Total</th>
                  <th className="pb-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {docs.map((purchase) => (
                  <tr key={purchase._id}>
                    <td className="py-2.5 pr-2 font-semibold text-ink-500">{formatDate(purchase.date)}</td>
                    <td className="py-2.5 pr-2 font-bold text-ink-900">
                      {purchase.supplierName}
                      {purchase.kind === "return" && (
                        <span className="ml-1.5"><Badge tone="red">Return</Badge></span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 font-mono text-[9.5px] text-ink-500">{purchase.invoiceNumber}</td>
                    <td className="py-2.5 text-right font-semibold text-ink-600">{formatPaisa(purchase.taxAmount)}</td>
                    <td className="py-2.5 text-right font-extrabold text-ink-900">{formatPaisa(purchase.total)}</td>
                    <td className="py-2.5 text-right">
                      {purchase.total - purchase.paidAmount > 0 ? (
                        <Badge tone="amber">{formatPaisa(purchase.total - purchase.paidAmount)}</Badge>
                      ) : (
                        <Badge tone="brand">Paid</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Return a purchase"
        description="Reverses the whole bill: stock out, supplier balance, input VAT and journal."
      >
        {returnable.length === 0 ? (
          <p className="text-[10.5px] text-ink-400">No purchases to return yet.</p>
        ) : (
          <ActionForm action={returnPurchaseAction} submitLabel="Post return" pendingLabel="Posting…">
            <input type="hidden" name="businessId" value={businessId} />
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Purchase</span>
              <select name="purchaseId" required className={inputClass}>
                {returnable.map((doc) => (
                  <option key={doc._id} value={doc._id}>
                    {doc.invoiceNumber} · {doc.supplierName} · {formatPaisa(doc.total)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Reason</span>
              <input name="reason" maxLength={200} placeholder="Damaged goods, wrong item…" className={inputClass} />
            </label>
          </ActionForm>
        )}
      </SectionCard>
    </div>
  );
}
