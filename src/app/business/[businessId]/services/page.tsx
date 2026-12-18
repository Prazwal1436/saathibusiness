import { Suspense } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate, titleCase } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";
import {
  billAllDueAction,
  billServiceNowAction,
  createServiceContractAction,
  setServiceContractStatusAction,
  updateServiceContractAction,
} from "@/server/actions/services";

export default function ServicesPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Services params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const intervalOptions = [
  ["daily", "Daily"],
  ["weekly", "Weekly"],
  ["monthly", "Monthly"],
  ["quarterly", "Quarterly"],
  ["four_monthly", "Every 4 months"],
  ["half_yearly", "Half-yearly"],
  ["yearly", "Yearly"],
  ["custom", "Custom days"],
] as const;

async function Services({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  await requireBusinessAccess(businessId);

  const { serviceContracts, billingOccurrences, parties, sales } = await collections();
  const [contracts, occurrences, customers, saleDocs] = await Promise.all([
    serviceContracts.find({ businessId }).sort({ createdAt: -1 }).limit(100).toArray(),
    billingOccurrences.find({ businessId }).sort({ createdAt: -1 }).limit(30).toArray(),
    parties.find({ businessId, roles: "customer" }).sort({ name: 1 }).limit(300).toArray(),
    sales.find({ businessId }).sort({ date: -1 }).limit(500).toArray(),
  ]);
  const saleById = new Map(saleDocs.map((sale) => [sale._id, sale]));
  const now = new Date();

  const occurrenceRows = occurrences.map((occurrence) => {
    const sale = occurrence.saleId ? saleById.get(occurrence.saleId) : null;
    const due = sale ? sale.total - sale.paidAmount : occurrence.total;
    const overdue = Boolean(
      occurrence.status === "invoiced" && occurrence.dueAt && occurrence.dueAt < now && due > 0,
    );
    return { occurrence, sale, due, overdue };
  });
  const overdueCount = occurrenceRows.filter((row) => row.overdue).length;
  const outstanding = occurrenceRows.reduce(
    (sum, row) => sum + (row.occurrence.status === "invoiced" ? row.due : 0),
    0,
  );

  const active = contracts.filter((contract) => contract.status === "active");
  const monthlyFactor = (contract: (typeof contracts)[number]) => {
    switch (contract.interval) {
      case "daily":
        return 30;
      case "weekly":
        return 4.33;
      case "monthly":
        return 1;
      case "quarterly":
        return 1 / 3;
      case "four_monthly":
        return 1 / 4;
      case "half_yearly":
        return 1 / 6;
      case "yearly":
        return 1 / 12;
      case "custom":
        return 30 / Math.max(1, contract.customIntervalDays ?? 30);
    }
  };
  const monthly = active.reduce(
    (sum, contract) => sum + Math.round(contract.amount * monthlyFactor(contract)),
    0,
  );
  const dueNow = active.filter((contract) => contract.nextBillingAt <= now).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Services
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Recurring services
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            Contracts bill on schedule. Each period is invoiced exactly once, even if billing is run twice.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Active contracts" value={active.length} hint={`${contracts.length} total`} icon="refresh" />
        <StatCard label="Recurring / month" value={formatPaisa(monthly)} hint="Approximate MRR" icon="trend" tone="gold" />
        <StatCard label="Due now" value={dueNow} hint="Ready to generate" icon="clock" tone="sky" />
        <StatCard label="Outstanding" value={formatPaisa(outstanding)} hint="Unpaid service invoices" icon="wallet" tone="violet" />
        <StatCard label="Overdue" value={overdueCount} hint="Past the due date" icon="alert" tone="gold" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.25fr_0.75fr]">
        <div className="space-y-4">
          <SectionCard
            title="Contracts"
            description="Price changes apply to future periods only. Billing recovers missed cycles without duplicates."
            action={
              <ActionForm
                action={billAllDueAction}
                submitLabel="Bill all due"
                pendingLabel="Billing…"
                resetOnSuccess={false}
                className="space-y-0"
                submitClassName="!px-3 !py-1.5 !text-[9.5px]"
              >
                <input type="hidden" name="businessId" value={businessId} />
              </ActionForm>
            }
          >
            {contracts.length === 0 ? (
              <EmptyState icon="refresh" title="No service contracts" body="Create a recurring plan beside this card to start monthly billing." />
            ) : (
              <ul className="divide-y divide-line/70">
                {contracts.map((contract) => (
                  <li key={contract._id} className="flex flex-wrap items-center gap-2.5 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-bold text-ink-900">
                        {contract.title}
                        <Badge tone={contract.status === "active" ? "brand" : contract.status === "paused" ? "amber" : "neutral"}>
                          {titleCase(contract.status)}
                        </Badge>
                      </p>
                      <p className="truncate text-[9px] font-semibold text-ink-400">
                        {contract.customerName} · {titleCase(contract.interval)} · next {formatDate(contract.nextBillingAt)}
                      </p>
                    </div>
                    <span className="text-[11px] font-extrabold text-ink-800">{formatPaisa(contract.amount)}</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {contract.status === "active" && (
                        <ActionForm
                          action={billServiceNowAction}
                          submitLabel="Bill now"
                          pendingLabel="…"
                          resetOnSuccess={false}
                          className="space-y-0"
                          submitClassName="!px-2.5 !py-1.5 !text-[9.5px]"
                        >
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="contractId" value={contract._id} />
                        </ActionForm>
                      )}
                      <form action={setServiceContractStatusAction} className="flex items-center gap-1.5">
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="contractId" value={contract._id} />
                        <select name="status" defaultValue={contract.status} className="h-8 rounded-lg border border-line bg-white px-1.5 text-[9.5px] font-bold text-ink-600">
                          <option value="active">Active</option>
                          <option value="paused">Paused</option>
                          <option value="ended">Ended</option>
                        </select>
                        <button type="submit" className="rounded-lg border border-line bg-white px-2 py-1.5 text-[9.5px] font-bold text-ink-500 hover:text-ink-900">
                          Save
                        </button>
                      </form>
                    </div>
                    <details className="w-full basis-full rounded-xl border border-line bg-sand-50/60 px-2.5 py-2">
                      <summary className="cursor-pointer text-[9.5px] font-extrabold text-brand-700">
                        Edit terms · renewal {contract.renewalNote || "not set"}
                      </summary>
                      <ActionForm
                        action={updateServiceContractAction}
                        submitLabel="Save terms"
                        className="mt-2 space-y-2"
                        submitClassName="!px-3 !py-1.5 !text-[9.5px]"
                      >
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="contractId" value={contract._id} />
                        <div className="grid gap-2 sm:grid-cols-3">
                          <label className="block">
                            <span className="mb-1 block text-[9px] font-bold text-ink-600">Amount</span>
                            <input name="amount" type="number" min="0.01" step="0.01" defaultValue={(contract.amount / 100).toFixed(2)} className={inputClass} />
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[9px] font-bold text-ink-600">Tax %</span>
                            <input name="taxRate" type="number" min="0" max="100" step="0.01" defaultValue={contract.taxRate} className={inputClass} />
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[9px] font-bold text-ink-600">Due days</span>
                            <input name="dueDays" type="number" min="0" step="1" defaultValue={contract.dueDays} className={inputClass} />
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[9px] font-bold text-ink-600">Interval</span>
                            <select name="interval" defaultValue={contract.interval} className={inputClass}>
                              {intervalOptions.map(([value, label]) => (
                                <option key={value} value={value}>{label}</option>
                              ))}
                            </select>
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[9px] font-bold text-ink-600">Custom days</span>
                            <input name="customIntervalDays" type="number" min="1" max="366" defaultValue={contract.customIntervalDays ?? 30} className={inputClass} />
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[9px] font-bold text-ink-600">Renewal note</span>
                            <input name="renewalNote" maxLength={240} defaultValue={contract.renewalNote ?? ""} className={inputClass} />
                          </label>
                        </div>
                      </ActionForm>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Billing occurrences" description="One row per contract period. Invoiced periods are locked.">
            {occurrences.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">Nothing billed yet. Run “Generate due invoices” when a contract is due.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {occurrenceRows.map(({ occurrence, sale, due, overdue }) => (
                  <li key={occurrence._id} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="text-[10.5px] font-bold text-ink-800">
                        {formatDate(occurrence.periodStart)} → {formatDate(occurrence.periodEnd)}
                      </p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {formatPaisa(occurrence.total)}
                        {occurrence.dueAt ? ` · due ${formatDate(occurrence.dueAt)}` : ""}
                        {sale ? ` · ${sale.invoiceNumber} · ${formatPaisa(due)} unpaid` : ""}
                      </p>
                    </div>
                    {overdue && <Badge tone="red">Overdue</Badge>}
                    <Badge tone={occurrence.status === "invoiced" ? "brand" : occurrence.status === "skipped" ? "neutral" : "amber"}>
                      {titleCase(occurrence.status)}
                    </Badge>
                    {sale && (
                      <Link href={`/business/${businessId}/sales/${sale._id}`} className="text-[9px] font-bold text-brand-700 hover:text-brand-800">
                        Invoice
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <SectionCard title="New service contract" description="Fixed recurring amount with a tax rate.">
          <ActionForm action={createServiceContractAction} submitLabel="Create contract" pendingLabel="Saving…">
            <input type="hidden" name="businessId" value={businessId} />
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Customer</span>
              <select name="customerId" required className={inputClass}>
                <option value="">Select customer…</option>
                {customers.map((customer) => (
                  <option key={customer._id} value={customer._id}>
                    {customer.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Service title</span>
              <input name="title" required placeholder="Monthly cleaning" className={inputClass} />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Amount (NPR)</span>
                <input name="amount" type="number" min="0.01" step="0.01" required className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Tax %</span>
                <input name="taxRate" type="number" min="0" max="100" step="0.01" defaultValue="13" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Interval</span>
                <select name="interval" defaultValue="monthly" className={inputClass}>
                  {intervalOptions.map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">First bill date</span>
                <input name="startDate" type="date" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Due days</span>
                <input name="dueDays" type="number" min="0" step="1" defaultValue="7" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Custom days</span>
                <input name="customIntervalDays" type="number" min="1" max="366" defaultValue="30" className={inputClass} />
              </label>
              <label className="col-span-2 block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Renewal conditions</span>
                <input name="renewalNote" maxLength={240} placeholder="Auto-renews unless cancelled 7 days before" className={inputClass} />
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
              <input name="notes" placeholder="Optional" className={inputClass} />
            </label>
          </ActionForm>
        </SectionCard>
      </div>
    </div>
  );
}
