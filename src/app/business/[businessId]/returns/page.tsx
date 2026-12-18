import { Suspense } from "react";
import Link from "next/link";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard, type BadgeTone } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate, formatDateTime } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";

export default function ReturnsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Returns params={params} />
    </Suspense>
  );
}

const kindTone: Record<string, BadgeTone> = {
  "Sale credit note": "red",
  "Purchase return": "amber",
  "Order cancellation": "violet",
  "Payment refund": "sky",
  "Deposit settlement": "neutral",
  "Service ended": "neutral",
};

interface ReturnRow {
  id: string;
  kind: string;
  reference: string;
  original: string;
  party: string;
  amount: number;
  detail: string;
  at: Date;
  href: string;
}

async function Returns({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  await requireBusinessAccess(businessId);

  const { orders, payments, purchases, rentals, sales, serviceContracts } =
    await collections();

  const [voidedSales, purchaseReturns, cancelledOrders, refunds, returnedRentals, endedContracts] =
    await Promise.all([
      sales.find({ businessId, status: "void" }).sort({ voidedAt: -1 }).limit(100).toArray(),
      purchases.find({ businessId, kind: "return" }).sort({ date: -1 }).limit(100).toArray(),
      orders.find({ businessId, status: "cancelled" }).sort({ cancelledAt: -1 }).limit(100).toArray(),
      payments.find({ businessId, kind: "refund" }).sort({ date: -1 }).limit(100).toArray(),
      rentals.find({ businessId, status: "returned", deposit: { $gt: 0 } }).sort({ returnedAt: -1 }).limit(100).toArray(),
      serviceContracts.find({ businessId, status: "ended" }).sort({ updatedAt: -1 }).limit(50).toArray(),
    ]);

  const refundIds = cancelledOrders
    .map((order) => order.refundPaymentId)
    .filter((id): id is string => Boolean(id));
  const refundDocs = refundIds.length
    ? await payments.find({ _id: { $in: refundIds }, businessId }).toArray()
    : [];
  const refundById = new Map(refundDocs.map((doc) => [doc._id, doc]));

  const rows: ReturnRow[] = [
    ...voidedSales.map((sale) => ({
      id: `${sale._id}-cn`,
      kind: "Sale credit note",
      reference: sale.creditNoteNumber ?? `CN-${sale.invoiceNumber}`,
      original: sale.invoiceNumber,
      party: sale.customerName,
      amount: sale.total,
      detail: sale.voidReason || "Voided invoice",
      at: sale.voidedAt ?? sale.createdAt,
      href: `/business/${businessId}/sales/${sale._id}`,
    })),
    ...purchaseReturns.map((purchase) => ({
      id: `${purchase._id}-return`,
      kind: "Purchase return",
      reference: purchase.invoiceNumber,
      original: purchase.relatedPurchaseId ?? "",
      party: purchase.supplierName,
      amount: purchase.total,
      detail: purchase.notes || "Returned to supplier",
      at: purchase.date,
      href: `/business/${businessId}/purchases`,
    })),
    ...cancelledOrders.map((order) => {
      const refund = order.refundPaymentId ? refundById.get(order.refundPaymentId) : null;
      return {
        id: `${order._id}-cancel`,
        kind: "Order cancellation",
        reference: order.orderNumber,
        original: order.invoiceId ?? "",
        party: order.customerName,
        amount: refund?.amount ?? 0,
        detail: refund
          ? `Refund ${refund.number ?? ""} via ${refund.method}`
          : "Cancelled; no advance refund was needed",
        at: order.cancelledAt ?? order.updatedAt,
        href: `/business/${businessId}/orders/${order._id}`,
      };
    }),
    ...refunds.map((payment) => ({
      id: `${payment._id}-refund`,
      kind: "Payment refund",
      reference: payment.number ?? payment._id.slice(-6),
      original: payment.refundOf ?? payment.referenceId ?? "",
      party: payment.partyName,
      amount: payment.amount,
      detail: `${payment.method} · ${payment.note}`,
      at: payment.date,
      href: `/business/${businessId}/payments/${payment._id}`,
    })),
    ...returnedRentals.map((rental) => ({
      id: `${rental._id}-deposit`,
      kind: "Deposit settlement",
      reference: rental.rentalNumber,
      original: rental.invoiceId ?? "",
      party: rental.customerName,
      amount: rental.depositRefunded + rental.depositForfeited,
      detail: `Refunded ${formatPaisa(rental.depositRefunded)} · kept ${formatPaisa(rental.depositForfeited)}`,
      at: rental.returnedAt ?? rental.updatedAt,
      href: `/business/${businessId}/rentals`,
    })),
    ...endedContracts.map((contract) => ({
      id: `${contract._id}-ended`,
      kind: "Service ended",
      reference: contract.title,
      original: "",
      party: contract.customerName,
      amount: 0,
      detail: contract.renewalNote || "Contract ended",
      at: contract.updatedAt,
      href: `/business/${businessId}/services`,
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  const totalAmount = rows.reduce((sum, row) => sum + row.amount, 0);
  const financialRows = rows.filter((row) =>
    ["Sale credit note", "Purchase return", "Payment refund", "Deposit settlement"].includes(row.kind),
  );

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Returns &amp; refunds
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Returns, cancellations &amp; refunds
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Every reversal references its original document. Finalized records stay
          intact; refunds are shown from actual payment movements, not from a
          changed invoice status.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Reversals" value={rows.length} hint="Last 100 per source" icon="refresh" />
        <StatCard label="Total reversed" value={formatPaisa(totalAmount)} hint="Credit notes, refunds, deposits" icon="wallet" tone="gold" />
        <StatCard label="Financial documents" value={financialRows.length} hint="Credit notes, returns, refunds" icon="file" tone="sky" />
        <StatCard label="Order cancellations" value={cancelledOrders.length} hint="With refund links" icon="layers" tone="violet" />
      </div>

      <SectionCard title="Reversal register" description="Newest first, from the documents that recorded each reversal.">
        {rows.length === 0 ? (
          <EmptyState icon="refresh" title="No returns or refunds" body="Voids, purchase returns, cancelled orders, refunds and deposit settlements appear here." />
        ) : (
          <ul className="divide-y divide-line/70">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-start gap-2 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold text-ink-800">
                    {row.reference}
                    <Badge tone={kindTone[row.kind] ?? "neutral"}>{row.kind}</Badge>
                  </p>
                  <p className="text-[8.5px] font-semibold text-ink-400">
                    {row.party}
                    {row.original ? ` · original ${row.original}` : ""}
                    {" · "}{row.detail}
                    {" · "}{formatDateTime(row.at)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10.5px] font-extrabold text-ink-800">
                    {row.amount ? formatPaisa(row.amount) : "—"}
                  </p>
                  {row.href && (
                    <Link href={row.href} className="text-[8.5px] font-bold text-brand-700">
                      Open
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <p className="text-[9px] leading-relaxed text-ink-400">
        Last refreshed {formatDate(new Date())}. Returns restore stock through the
        inventory ledger; financial reversals post through the accounting engine.
        Approval for sensitive reversals follows the permissions on each module.
      </p>
    </div>
  );
}
