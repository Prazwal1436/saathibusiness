import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, SectionCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate, formatDateTime, titleCase } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import type { OrderStatus } from "@/lib/types";
import { requireBusinessAccess } from "@/server/auth";
import {
  cancelOrderAction,
  fulfillOrderAction,
  releaseOrderStockAction,
  reserveOrderStockAction,
  setOrderStatusAction,
} from "@/server/actions/orders";

export default function OrderDetailPage({
  params,
}: {
  params: Promise<{ businessId: string; orderId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OrderDetail params={params} />
    </Suspense>
  );
}

// Mirrors the manual transitions enforced by the server.
const MANUAL_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  draft: ["quoted", "confirmed"],
  quoted: ["confirmed"],
  confirmed: ["in_progress", "ready"],
  in_progress: ["ready"],
  ready: ["closed"],
  partially_fulfilled: ["closed"],
  fulfilled: ["closed"],
  closed: [],
  cancelled: [],
};

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-ink-950 px-4 py-2 text-[11.5px] font-extrabold text-white shadow-soft transition-all hover:bg-ink-800";
const softButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 py-2 text-[11.5px] font-bold text-ink-600 transition-colors hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700";

async function OrderDetail({
  params,
}: {
  params: Promise<{ businessId: string; orderId: string }>;
}) {
  const { businessId, orderId } = await params;
  await requireBusinessAccess(businessId);

  const { orders, workOrders } = await collections();
  const order = await orders.findOne({ _id: orderId, businessId });
  if (!order) notFound();

  const relatedWorkOrders = await workOrders
    .find({ businessId, orderId: order._id })
    .sort({ createdAt: -1 })
    .toArray();
  const productionCost = relatedWorkOrders.reduce(
    (sum, entry) =>
      sum + (entry.status === "completed" ? entry.totalCost : entry.materialCost),
    0,
  );

  const nextStatuses = MANUAL_TRANSITIONS[order.status] ?? [];
  const canFulfill =
    !order.invoiceId &&
    !["cancelled", "fulfilled", "closed", "draft", "quoted"].includes(order.status);
  const canCancel = !order.invoiceId && order.status !== "cancelled" && order.status !== "closed";
  const balance = order.total - order.advancePaid;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Order
          </p>
          <h1 className="mt-2 flex flex-wrap items-center gap-2 text-[24px] font-extrabold tracking-[-0.035em] text-ink-950">
            {order.orderNumber}
            <Badge tone={order.status === "cancelled" ? "red" : order.status === "fulfilled" ? "brand" : "sky"}>
              {titleCase(order.status)}
            </Badge>
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            {order.customerName} · created {formatDateTime(order.createdAt)}
            {order.dueDate ? ` · due ${formatDate(order.dueDate)}` : ""}
          </p>
        </div>
        <Link
          href={`/business/${businessId}/orders`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-[11px] font-bold text-ink-500 hover:text-ink-900"
        >
          <Icon name="arrow-right" size={12} className="rotate-180" />
          All orders
        </Link>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-4">
          <SectionCard title="Order lines" description="Prices are exclusive of tax.">
            <table className="w-full text-left text-[11px]">
              <thead>
                <tr className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                  <th className="pb-2">Item</th>
                  <th className="pb-2 text-right">Qty</th>
                  <th className="pb-2 text-right">Rate</th>
                  <th className="pb-2 text-right">Tax</th>
                  <th className="pb-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {order.lines.map((line, index) => (
                  <tr key={`${line.productId}-${index}`}>
                    <td className="py-2.5 pr-2 font-bold text-ink-900">{line.name}</td>
                    <td className="py-2.5 text-right font-semibold text-ink-600">{line.qty}</td>
                    <td className="py-2.5 text-right font-semibold text-ink-600">{formatPaisa(line.unitPrice)}</td>
                    <td className="py-2.5 text-right font-semibold text-ink-500">{formatPaisa(line.taxAmount)}</td>
                    <td className="py-2.5 text-right font-extrabold text-ink-900">{formatPaisa(line.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <dl className="mt-4 ml-auto w-full max-w-[260px] space-y-2 border-t border-line pt-3 text-[11px]">
              {[
                ["Subtotal", formatPaisa(order.subtotal)],
                ["VAT", formatPaisa(order.taxAmount)],
                ["Order total", formatPaisa(order.total)],
                ["Advance received", formatPaisa(order.advancePaid)],
                ["Balance", formatPaisa(balance)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <dt className="font-semibold text-ink-400">{label}</dt>
                  <dd className="font-extrabold text-ink-900">{value}</dd>
                </div>
              ))}
            </dl>

            {order.notes && (
              <p className="mt-4 rounded-xl bg-sand-50 px-3 py-2.5 text-[10px] leading-relaxed text-ink-500">
                {order.notes}
              </p>
            )}
          </SectionCard>

          {order.invoiceId && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3">
              <p className="text-[11.5px] font-bold text-brand-800">This order was invoiced.</p>
              <Link
                href={`/business/${businessId}/sales/${order.invoiceId}`}
                className="text-[11px] font-extrabold text-brand-700 hover:text-brand-900"
              >
                Open invoice →
              </Link>
            </div>
          )}

          <SectionCard
            title="Production & order margin"
            description="Costs come from linked work orders, not estimates."
          >
            {relatedWorkOrders.length === 0 ? (
              <p className="text-[10.5px] leading-relaxed text-ink-400">
                No work orders linked yet. Start one in{" "}
                <Link
                  href={`/business/${businessId}/production`}
                  className="font-bold text-brand-700"
                >
                  Production
                </Link>{" "}
                and choose this order.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-line/70">
                  {relatedWorkOrders.map((entry) => (
                    <li key={entry._id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="truncate text-[10.5px] font-bold text-ink-800">
                          {entry.workOrderNumber} · {entry.productName}
                        </p>
                        <p className="text-[8.5px] font-semibold text-ink-400">
                          {entry.status.replace(/_/g, " ")} · {entry.qtyProduced || entry.qtyPlanned} units
                        </p>
                      </div>
                      <span className="text-[10.5px] font-extrabold text-ink-800 tabular">
                        {formatPaisa(entry.status === "completed" ? entry.totalCost : entry.materialCost)}
                      </span>
                    </li>
                  ))}
                </ul>
                <dl className="mt-3 space-y-2 border-t border-line pt-3 text-[11px]">
                  {[
                    ["Order value", formatPaisa(order.total), "text-ink-900"],
                    ["Production cost", formatPaisa(productionCost), "text-ink-900"],
                    ["Gross margin", formatPaisa(order.total - productionCost), order.total - productionCost >= 0 ? "text-brand-700" : "text-red-600"],
                  ].map(([label, value, tone]) => (
                    <div key={label} className="flex items-center justify-between gap-3">
                      <dt className="font-semibold text-ink-400">{label}</dt>
                      <dd className={`font-extrabold tabular ${tone}`}>{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 text-[8.5px] leading-relaxed text-ink-400">
                  Margin excludes rent, salaries and other overheads; it is the order&apos;s gross contribution.
                </p>
              </>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4">
          {canFulfill && (
            <SectionCard
              title="Fulfill & invoice"
              description="Posts stock-out, revenue and VAT, and applies any advance. Creates the invoice."
            >
              <form action={fulfillOrderAction}>
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="orderId" value={order._id} />
                <button type="submit" className={buttonClass}>
                  <Icon name="receipt" size={13} />
                  Fulfill & issue invoice
                </button>
              </form>
              <p className="mt-2 text-[9px] leading-relaxed text-ink-400">
                A short-lived server lock prevents two people invoicing the same order at once.
              </p>
            </SectionCard>
          )}

          {nextStatuses.length > 0 && (
            <SectionCard title="Move status" description="Payment status stays separate from order status.">
              <form action={setOrderStatusAction} className="space-y-2.5">
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="orderId" value={order._id} />
                <select
                  name="status"
                  className="h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 focus:border-brand-400 focus:bg-white focus:outline-none"
                >
                  {nextStatuses.map((status) => (
                    <option key={status} value={status}>
                      {titleCase(status)}
                    </option>
                  ))}
                </select>
                <button type="submit" className={softButtonClass}>
                  Update status
                </button>
              </form>
            </SectionCard>
          )}

          {canCancel && (
            <SectionCard
              title="Stock reservation"
              description="Holds available stock until this order is fulfilled or cancelled."
            >
              {order.stockReservedAt ? (
                <>
                  <p className="mb-2 text-[10.5px] font-semibold text-brand-700">
                    Reserved since {formatDateTime(order.stockReservedAt)}.
                  </p>
                  <ActionForm action={releaseOrderStockAction} submitLabel="Release reservation" pendingLabel="Releasing…">
                    <input type="hidden" name="businessId" value={businessId} />
                    <input type="hidden" name="orderId" value={order._id} />
                  </ActionForm>
                </>
              ) : (
                <ActionForm action={reserveOrderStockAction} submitLabel="Reserve stock" pendingLabel="Reserving…">
                  <input type="hidden" name="businessId" value={businessId} />
                  <input type="hidden" name="orderId" value={order._id} />
                </ActionForm>
              )}
              <p className="mt-2 text-[9px] leading-relaxed text-ink-400">
                Reserved units are excluded from the available stock shown at checkout.
              </p>
            </SectionCard>
          )}

          {canCancel && (
            <SectionCard
              title="Cancel order"
              description="Any recorded advance is refunded by cash and the order is kept for history."
            >
              <form action={cancelOrderAction}>
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="orderId" value={order._id} />
                <button type="submit" className={softButtonClass}>
                  <Icon name="alert" size={12} />
                  Cancel order
                </button>
              </form>
            </SectionCard>
          )}
        </div>
      </div>
    </div>
  );
}
