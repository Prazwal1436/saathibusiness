import { Suspense } from "react";
import Link from "next/link";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";

export default function PaymentsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Payments params={params} />
    </Suspense>
  );
}

async function Payments({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  await requireBusinessAccess(businessId);

  const { payments } = await collections();
  const docs = await payments
    .find({ businessId })
    .sort({ date: -1 })
    .limit(100)
    .toArray();

  const received = docs
    .filter((doc) => doc.direction === "in")
    .reduce((sum, doc) => sum + doc.amount, 0);
  const paidOut = docs
    .filter((doc) => doc.direction === "out")
    .reduce((sum, doc) => sum + doc.amount, 0);
  const advances = docs.reduce((sum, doc) => sum + (doc.unallocatedAmount ?? 0), 0);
  const unreconciled = docs.filter((doc) => !doc.reconciledAt).length;

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Payments
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Payment register
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Every receipt, supplier payment, order deposit and advance from one shared ledger.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Received" value={formatPaisa(received)} hint="Last 100 payments" icon="banknote" />
        <StatCard label="Paid out" value={formatPaisa(paidOut)} hint="Suppliers and refunds" icon="wallet" tone="gold" />
        <StatCard label="Held advances" value={formatPaisa(advances)} hint="Unallocated customer credit" icon="layers" tone="sky" />
        <StatCard label="Unreconciled" value={unreconciled} hint="Not matched to a statement" icon="alert" tone="violet" />
      </div>

      <SectionCard title="Payments" description="Newest first, last 100. Open one for its receipt and allocations.">
        {docs.length === 0 ? (
          <EmptyState
            icon="wallet"
            title="No payments yet"
            body="Receipts from Khata, QR settlements, order deposits and supplier payments all land here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[11px]">
              <thead>
                <tr className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                  <th className="pb-2">Number</th>
                  <th className="pb-2">Date</th>
                  <th className="pb-2">Party</th>
                  <th className="pb-2">Kind</th>
                  <th className="pb-2">Method</th>
                  <th className="pb-2 text-right">Amount</th>
                  <th className="pb-2 text-right">Advance</th>
                  <th className="pb-2">Reconciled</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {docs.map((doc) => (
                  <tr key={doc._id}>
                    <td className="py-2.5 pr-2 font-mono text-[9.5px] font-bold text-ink-700">
                      {doc.number ?? "—"}
                    </td>
                    <td className="py-2.5 pr-2 font-semibold text-ink-500">{formatDate(doc.date)}</td>
                    <td className="py-2.5 pr-2 font-bold text-ink-900">{doc.partyName}</td>
                    <td className="py-2.5 pr-2">
                      <Badge tone={doc.direction === "in" ? "brand" : "amber"}>
                        {doc.kind ?? (doc.direction === "in" ? "receipt" : "payment")}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-2 font-semibold capitalize text-ink-600">{doc.method}</td>
                    <td className="py-2.5 text-right font-extrabold text-ink-900">{formatPaisa(doc.amount)}</td>
                    <td className="py-2.5 text-right font-semibold text-ink-600">
                      {doc.unallocatedAmount ? formatPaisa(doc.unallocatedAmount) : "—"}
                    </td>
                    <td className="py-2.5">
                      {doc.reconciledAt ? (
                        <Badge tone="brand">Yes</Badge>
                      ) : (
                        <Badge tone="neutral">No</Badge>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      <Link
                        href={`/business/${businessId}/payments/${doc._id}`}
                        className="text-[10px] font-bold text-brand-700 hover:text-brand-800"
                      >
                        Receipt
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
