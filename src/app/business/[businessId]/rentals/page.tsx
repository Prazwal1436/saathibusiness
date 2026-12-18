import { Suspense } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import {
  Badge,
  EmptyState,
  SectionCard,
  StatCard,
  type BadgeTone,
} from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { canPostDocuments, requireBusinessAccess } from "@/server/auth";
import {
  cancelRentalAction,
  checkoutRentalAction,
  createRentalAction,
  extendRentalAction,
  invoiceRentalAction,
  returnRentalAction,
} from "@/server/actions/rentals";

export default function RentalsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Rentals params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const statusTone: Record<string, BadgeTone> = {
  reserved: "sky",
  out: "brand",
  late: "amber",
  returned: "neutral",
  cancelled: "red",
};

async function Rentals({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);
  const canManage = canPostDocuments(membership);

  const { parties, products, rentals } = await collections();
  const [docs, productDocs, customers] = await Promise.all([
    rentals.find({ businessId }).sort({ createdAt: -1 }).limit(100).toArray(),
    products.find({ businessId, status: "active" }).sort({ name: 1 }).limit(500).toArray(),
    parties.find({ businessId, roles: "customer" }).sort({ name: 1 }).limit(300).toArray(),
  ]);

  const now = new Date();
  const isLate = (doc: (typeof docs)[number]) =>
    doc.status === "out" && doc.endDate < now;
  const live = docs.filter((doc) => doc.status === "reserved" || doc.status === "out");
  const depositsHeld = live.reduce((sum, doc) => sum + doc.deposit, 0);
  const overdue = docs.filter(isLate).length;

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Rentals
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Rentals &amp; reservations
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Availability is checked against overlapping bookings. Security deposits stay a liability, not revenue.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Reserved" value={docs.filter((doc) => doc.status === "reserved").length} hint="Not handed over" icon="calendar" />
        <StatCard label="Out now" value={docs.filter((doc) => doc.status === "out").length} hint="With customers" icon="box" tone="sky" />
        <StatCard label="Deposits held" value={formatPaisa(depositsHeld)} hint="Refundable liability" icon="wallet" tone="gold" />
        <StatCard label="Overdue returns" value={overdue} hint="Past the return date" icon="alert" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <SectionCard
          title="Rental register"
          description="Deposits settle on return; charges are kept separate from rent."
          action={<Badge tone="neutral">{docs.length} records</Badge>}
        >
          {docs.length === 0 ? (
            <EmptyState icon="calendar" title="No rentals" body="Reserve an item with the form beside this card." />
          ) : (
            <ul className="divide-y divide-line/70">
              {docs.map((doc) => {
                const late = isLate(doc);
                const status = late ? "late" : doc.status;
                return (
                  <li key={doc._id} className="space-y-2 py-3.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-bold text-ink-900">
                          {doc.itemName}
                          <span className="font-mono text-[9px] font-bold text-ink-400">{doc.rentalNumber}</span>
                          <Badge tone={statusTone[status] ?? "neutral"}>{status}</Badge>
                        </p>
                        <p className="text-[9.5px] font-semibold text-ink-400">
                          {doc.customerName}
                          {doc.customerPhone ? ` · ${doc.customerPhone}` : ""} · {formatDate(doc.startDate)} → {formatDate(doc.endDate)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] font-extrabold text-ink-800">{formatPaisa(doc.rateAmount)}</p>
                        <p className="text-[9px] font-semibold text-ink-400">deposit {formatPaisa(doc.deposit)}</p>
                      </div>
                    </div>

                    <p className="text-[9.5px] leading-relaxed text-ink-400">
                      {doc.qty} unit{doc.qty === 1 ? "" : "s"}
                      {doc.extensionDays > 0 ? ` · extended ${doc.extensionDays} day${doc.extensionDays === 1 ? "" : "s"} (+${formatPaisa(doc.extraCharge)})` : ""}
                      {doc.lateFee > 0 ? ` · late fee ${formatPaisa(doc.lateFee)}` : ""}
                      {doc.damageCharge > 0 ? ` · damage ${formatPaisa(doc.damageCharge)}` : ""}
                      {doc.status === "returned" ? ` · refunded ${formatPaisa(doc.depositRefunded)} · kept ${formatPaisa(doc.depositForfeited)}` : ""}
                      {doc.conditionOut ? ` · out: ${doc.conditionOut}` : ""}
                      {doc.conditionIn ? ` · in: ${doc.conditionIn}` : ""}
                      {doc.invoiceId ? " · invoiced" : ""}
                    </p>

                    {canManage && doc.status !== "returned" && doc.status !== "cancelled" && (
                      <details className="rounded-xl border border-line bg-sand-50/60 px-2.5 py-2">
                        <summary className="cursor-pointer text-[9.5px] font-extrabold text-brand-700">
                          Manage rental
                        </summary>
                        <div className="mt-2 space-y-2.5">
                          {doc.status === "reserved" && (
                            <>
                              <ActionForm action={checkoutRentalAction} submitLabel="Hand over" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                                <input type="hidden" name="businessId" value={businessId} />
                                <input type="hidden" name="rentalId" value={doc._id} />
                                <label className="block">
                                  <span className="mb-1 block text-[9px] font-bold text-ink-600">Deposit received by</span>
                                  <select name="depositMethod" defaultValue="cash" className={inputClass}>
                                    <option value="cash">Cash</option>
                                    <option value="bank">Bank</option>
                                    <option value="qr">QR</option>
                                    <option value="wallet">Wallet</option>
                                    <option value="fonepay">Fonepay</option>
                                  </select>
                                </label>
                              </ActionForm>
                              <ActionForm action={cancelRentalAction} submitLabel="Cancel reservation" className="space-y-0" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                                <input type="hidden" name="businessId" value={businessId} />
                                <input type="hidden" name="rentalId" value={doc._id} />
                              </ActionForm>
                            </>
                          )}

                          {(doc.status === "out" || late) && (
                            <>
                              <ActionForm action={extendRentalAction} submitLabel="Extend" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                                <input type="hidden" name="businessId" value={businessId} />
                                <input type="hidden" name="rentalId" value={doc._id} />
                                <div className="grid grid-cols-2 gap-2">
                                  <input name="days" type="number" min="1" defaultValue="1" aria-label="Extra days" className={inputClass} />
                                  <input name="extraCharge" type="number" min="0" step="0.01" placeholder="Extra charge" className={inputClass} />
                                </div>
                              </ActionForm>

                              <ActionForm action={returnRentalAction} submitLabel="Return & settle deposit" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                                <input type="hidden" name="businessId" value={businessId} />
                                <input type="hidden" name="rentalId" value={doc._id} />
                                <input name="conditionIn" maxLength={300} placeholder="Condition on return" className={inputClass} />
                                <div className="grid grid-cols-2 gap-2">
                                  <input name="lateFee" type="number" min="0" step="0.01" placeholder="Late fee" className={inputClass} />
                                  <input name="damageCharge" type="number" min="0" step="0.01" placeholder="Damage charge" className={inputClass} />
                                </div>
                              </ActionForm>

                              {!doc.invoiceId && (
                                <ActionForm action={invoiceRentalAction} submitLabel="Invoice rent" className="space-y-0" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                                  <input type="hidden" name="businessId" value={businessId} />
                                  <input type="hidden" name="rentalId" value={doc._id} />
                                </ActionForm>
                              )}
                            </>
                          )}
                        </div>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="New reservation" description="Overlapping bookings for the same item are refused.">
          {canManage ? (
            <ActionForm action={createRentalAction} submitLabel="Reserve" pendingLabel="Reserving…">
              <input type="hidden" name="businessId" value={businessId} />
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Customer</span>
                <select name="customerId" defaultValue="" className={inputClass}>
                  <option value="">Walk-in / no account</option>
                  {customers.map((customer) => (
                    <option key={customer._id} value={customer._id}>{customer.name}</option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Customer name</span>
                  <input name="customerName" maxLength={90} className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Phone</span>
                  <input name="customerPhone" maxLength={30} className={inputClass} />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Item from catalogue</span>
                <select name="productId" defaultValue="" className={inputClass}>
                  <option value="">No catalogue link</option>
                  {productDocs.map((product) => (
                    <option key={product._id} value={product._id}>{product.name} · {product.sku}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Item name</span>
                <input name="itemName" required placeholder="Camera, projector, room…" className={inputClass} />
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Quantity</span>
                  <input name="qty" type="number" min="0.001" step="0.001" defaultValue="1" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Rent for the period</span>
                  <input name="rateAmount" type="number" min="0" step="0.01" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Pickup</span>
                  <input name="startDate" type="date" required className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Return</span>
                  <input name="endDate" type="date" required className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Security deposit</span>
                  <input name="deposit" type="number" min="0" step="0.01" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Condition out</span>
                  <input name="conditionOut" maxLength={300} className={inputClass} />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                <input name="notes" maxLength={300} className={inputClass} />
              </label>
            </ActionForm>
          ) : (
            <p className="text-[10.5px] text-ink-400">Your role cannot create rentals.</p>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
