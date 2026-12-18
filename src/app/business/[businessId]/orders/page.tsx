import { Suspense } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";
import { titleCase } from "@/lib/format";

export default function OrdersPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Orders params={params} />
    </Suspense>
  );
}

const statusTone: Record<string, "brand" | "amber" | "sky" | "neutral" | "red" | "violet"> = {
  draft: "neutral",
  quoted: "sky",
  confirmed: "brand",
  in_progress: "violet",
  ready: "amber",
  partially_fulfilled: "amber",
  fulfilled: "brand",
  closed: "neutral",
  cancelled: "red",
};

async function Orders({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  await requireBusinessAccess(businessId);

  const { orders } = await collections();
  const docs = await orders.find({ businessId }).sort({ createdAt: -1 }).limit(100).toArray();

  const open = docs.filter((order) => !["closed", "cancelled", "fulfilled"].includes(order.status));
  const backlog = open.reduce((sum, order) => sum + order.total, 0);
  const advances = docs.reduce((sum, order) => sum + order.advancePaid, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Orders
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Orders & quotations
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            An order is not an invoice and an advance is not revenue. Statuses stay independent until you invoice.
          </p>
        </div>
        <Link
          href={`/business/${businessId}/orders/new`}
          className="inline-flex items-center gap-1.5 rounded-xl bg-ink-950 px-4 py-2.5 text-[11.5px] font-extrabold text-white hover:bg-ink-800"
        >
          <Icon name="plus" size={13} />
          New order
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Open orders" value={open.length} hint="Not yet fulfilled" icon="layers" />
        <StatCard label="Backlog value" value={formatPaisa(backlog)} hint="Open order totals" icon="chart" tone="gold" />
        <StatCard label="Advances held" value={formatPaisa(advances)} hint="Liability until invoiced" icon="wallet" tone="sky" />
      </div>

      <SectionCard title="All orders" description="Last 100, newest first.">
        {docs.length === 0 ? (
          <EmptyState
            icon="layers"
            title="No orders yet"
            body="Capture a quote or custom order, confirm it, collect an advance, then invoice it when it is fulfilled."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[11px]">
              <thead>
                <tr className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                  <th className="pb-2">Order</th>
                  <th className="pb-2">Customer</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2">Created</th>
                  <th className="pb-2 text-right">Advance</th>
                  <th className="pb-2 text-right">Total</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {docs.map((order) => (
                  <tr key={order._id}>
                    <td className="py-2.5 pr-2 font-mono text-[9.5px] font-bold text-ink-700">{order.orderNumber}</td>
                    <td className="py-2.5 pr-2 font-bold text-ink-900">{order.customerName}</td>
                    <td className="py-2.5 pr-2">
                      <Badge tone={statusTone[order.status] ?? "neutral"}>{titleCase(order.status)}</Badge>
                    </td>
                    <td className="py-2.5 pr-2 font-semibold text-ink-500">{formatDate(order.createdAt)}</td>
                    <td className="py-2.5 text-right font-semibold text-ink-600">{formatPaisa(order.advancePaid)}</td>
                    <td className="py-2.5 text-right font-extrabold text-ink-900">{formatPaisa(order.total)}</td>
                    <td className="py-2.5 text-right">
                      <Link href={`/business/${businessId}/orders/${order._id}`} className="text-[10px] font-bold text-brand-700 hover:text-brand-800">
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
