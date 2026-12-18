import { Suspense } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";
import { createPartyAction } from "@/server/actions/parties";
import { recordPaymentAction } from "@/server/actions/payments";

export default function KhataPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Khata params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Khata({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  await requireBusinessAccess(businessId);

  const { parties, payments } = await collections();
  const [partyDocs, recentPayments] = await Promise.all([
    parties.find({ businessId }).sort({ name: 1 }).limit(500).toArray(),
    payments.find({ businessId }).sort({ createdAt: -1 }).limit(10).toArray(),
  ]);

  const receivable = partyDocs.reduce((sum, party) => sum + Math.max(0, party.balance), 0);
  const payable = partyDocs.reduce((sum, party) => sum + Math.max(0, -party.balance), 0);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Khata
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Customers & suppliers
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Credit sales and purchases update these balances. Payments settle them with a balanced journal.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Receivable" value={formatPaisa(receivable)} hint="Customers owe you" icon="banknote" />
        <StatCard label="Payable" value={formatPaisa(payable)} hint="You owe suppliers" icon="truck" tone="gold" />
        <StatCard label="Accounts" value={partyDocs.length} hint="Customers and suppliers" icon="users" tone="sky" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_0.85fr]">
        <SectionCard title="Khata ledger" description="Positive = receivable, negative = payable.">
          {partyDocs.length === 0 ? (
            <EmptyState icon="users" title="No customers or suppliers" body="Add one with the form beside this card, or they are created from a sale/purchase." />
          ) : (
            <ul className="divide-y divide-line/70">
              {partyDocs.map((party) => (
                <li key={party._id} className="flex flex-wrap items-center gap-2.5 py-2.5 first:pt-0 last:pb-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sand-100 text-[9.5px] font-extrabold text-ink-600">
                    {party.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-bold text-ink-900">
                      <Link href={`/business/${businessId}/parties/${party._id}`} className="hover:text-brand-700">
                        {party.name}
                      </Link>
                    </p>
                    <p className="truncate text-[9px] font-semibold text-ink-400">
                      {party.phone || party.email || "No contact"}
                      {party.roles.length > 0 ? ` · ${party.roles.join(" / ")}` : ""}
                    </p>
                  </div>
                  <span className={`text-[11.5px] font-extrabold tabular ${party.balance > 0 ? "text-brand-700" : party.balance < 0 ? "text-amber-700" : "text-ink-400"}`}>
                    {formatPaisa(Math.abs(party.balance))}
                  </span>
                  <Badge tone={party.balance > 0 ? "brand" : party.balance < 0 ? "amber" : "neutral"}>
                    {party.balance > 0 ? "To receive" : party.balance < 0 ? "To pay" : "Settled"}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Add customer / supplier" description="A party can be both.">
            <ActionForm action={createPartyAction} submitLabel="Save party" pendingLabel="Saving…">
              <input type="hidden" name="businessId" value={businessId} />
              <div className="grid grid-cols-2 gap-2.5">
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Name</span>
                  <input name="name" required placeholder="Gita Traders" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Type</span>
                  <select name="partyType" defaultValue="customer" className={inputClass}>
                    <option value="customer">Customer</option>
                    <option value="supplier">Supplier</option>
                    <option value="both">Both</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Phone</span>
                  <input name="phone" placeholder="98XXXXXXXX" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">PAN / VAT</span>
                  <input name="pan" placeholder="123456789" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Opening balance</span>
                  <input name="openingBalance" type="number" step="0.01" defaultValue="0" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Balance type</span>
                  <select name="openingType" defaultValue="receivable" className={inputClass}>
                    <option value="receivable">They owe you</option>
                    <option value="payable">You owe them</option>
                  </select>
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Address</span>
                  <input name="address" placeholder="Birtamod, Jhapa" className={inputClass} />
                </label>
              </div>
              <p className="text-[9px] leading-relaxed text-ink-400">
                Opening balance: positive if they owe you, negative if you owe them.
              </p>
            </ActionForm>
          </SectionCard>

          <SectionCard title="Record payment" description="Cash, bank or QR. Posted to the accounts immediately.">
            <ActionForm action={recordPaymentAction} submitLabel="Post payment" pendingLabel="Posting…">
              <input type="hidden" name="businessId" value={businessId} />
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Party</span>
                <select name="partyId" required className={inputClass}>
                  <option value="">Select customer / supplier…</option>
                  {partyDocs.map((party) => (
                    <option key={party._id} value={party._id}>
                      {party.name} · {formatPaisa(party.balance)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Direction</span>
                  <select name="direction" defaultValue="in" className={inputClass}>
                    <option value="in">Received from customer</option>
                    <option value="out">Paid to supplier</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Method</span>
                  <select name="method" defaultValue="cash" className={inputClass}>
                    <option value="cash">Cash</option>
                    <option value="bank">Bank</option>
                    <option value="qr">QR</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Amount (NPR)</span>
                  <input name="amount" type="number" min="0.01" step="0.01" required className={inputClass} />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Note</span>
                <input name="note" placeholder="Against INV-2026-0001" className={inputClass} />
              </label>
            </ActionForm>
          </SectionCard>

          <SectionCard title="Recent payments">
            {recentPayments.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No payments recorded yet.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {recentPayments.map((payment) => (
                  <li key={payment._id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">{payment.partyName}</p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {payment.method} · {payment.direction === "in" ? "received" : "paid"}
                      </p>
                    </div>
                    <span className={`text-[10.5px] font-extrabold ${payment.direction === "in" ? "text-brand-700" : "text-amber-700"}`}>
                      {payment.direction === "in" ? "+" : "−"}
                      {formatPaisa(payment.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
