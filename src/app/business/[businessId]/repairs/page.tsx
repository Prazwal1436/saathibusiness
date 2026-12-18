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
  addRepairPartAction,
  approveRepairAction,
  createRepairJobAction,
  deliverRepairAction,
  invoiceRepairAction,
  repairStatusAction,
} from "@/server/actions/repairs";

export default function RepairsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Repairs params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const statusTone: Record<string, BadgeTone> = {
  received: "neutral",
  diagnosing: "sky",
  awaiting_approval: "amber",
  approved: "violet",
  in_progress: "sky",
  ready: "brand",
  delivered: "brand",
  cancelled: "red",
};

const NEXT_STATUS: Record<string, string[]> = {
  received: ["diagnosing", "cancelled"],
  diagnosing: ["awaiting_approval", "cancelled"],
  awaiting_approval: ["approved", "cancelled"],
  approved: ["in_progress", "cancelled"],
  in_progress: ["ready", "cancelled"],
  ready: ["delivered"],
  delivered: [],
  cancelled: [],
};

async function Repairs({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);
  const canManage = canPostDocuments(membership);

  const { parties, products, repairJobs } = await collections();
  const [jobs, productDocs, customers] = await Promise.all([
    repairJobs.find({ businessId }).sort({ createdAt: -1 }).limit(100).toArray(),
    products.find({ businessId, status: "active" }).sort({ name: 1 }).limit(500).toArray(),
    parties.find({ businessId, roles: "customer" }).sort({ name: 1 }).limit(300).toArray(),
  ]);

  const openJobs = jobs.filter(
    (job) => job.status !== "delivered" && job.status !== "cancelled",
  );
  const awaiting = jobs.filter((job) => job.status === "awaiting_approval");
  const ready = jobs.filter((job) => job.status === "ready");
  const partsCost = jobs.reduce((sum, job) => sum + job.partsCost, 0);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Repairs
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Repair &amp; maintenance
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Job cards for customer-owned items: condition, approval, parts, warranty and collection.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Open jobs" value={openJobs.length} hint={`${jobs.length} total`} icon="wrench" />
        <StatCard label="Awaiting approval" value={awaiting.length} hint="Customer decision" icon="phone" tone="gold" />
        <StatCard label="Ready for pickup" value={ready.length} hint="Completed work" icon="check" tone="sky" />
        <StatCard label="Parts cost" value={formatPaisa(partsCost)} hint="Consumed from stock" icon="box" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <SectionCard
          title="Job cards"
          description="Newest first. Parts leave stock at real cost; customer charges stay separate."
          action={<Badge tone="neutral">{jobs.length} jobs</Badge>}
        >
          {jobs.length === 0 ? (
            <EmptyState
              icon="wrench"
              title="No repair jobs"
              body="Open a job card for the first item received at the counter."
            />
          ) : (
            <ul className="divide-y divide-line/70">
              {jobs.map((job) => (
                <li key={job._id} className="space-y-2 py-3.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-bold text-ink-900">
                        {job.itemName}
                        <span className="font-mono text-[9px] font-bold text-ink-400">{job.jobNumber}</span>
                      </p>
                      <p className="text-[9.5px] font-semibold text-ink-400">
                        {job.customerName}
                        {job.customerPhone ? ` · ${job.customerPhone}` : ""}
                        {job.serialNumber ? ` · SN ${job.serialNumber}` : ""}
                        {job.assignedTechnician ? ` · ${job.assignedTechnician}` : ""}
                      </p>
                    </div>
                    <Badge tone={statusTone[job.status] ?? "neutral"}>{job.status.replace(/_/g, " ")}</Badge>
                  </div>

                  <p className="text-[9.5px] leading-relaxed text-ink-400">
                    {job.reportedProblem || "No problem description."}
                    {job.expectedCompletionAt ? ` · promised ${formatDate(job.expectedCompletionAt)}` : ""}
                  </p>

                  <p className="rounded-lg bg-sand-50 px-2.5 py-1.5 text-[9px] font-semibold text-ink-500">
                    Estimate {formatPaisa(job.estimatedCharges)} · labour {formatPaisa(job.labourCharge)} ·
                    parts cost {formatPaisa(job.partsCost)} · charged {formatPaisa(job.partsCharged)}
                    {job.parts.length > 0 ? ` · ${job.parts.map((part) => `${part.name} ×${part.qty}`).join(", ")}` : ""}
                    {job.approval.at ? ` · approved by ${job.approval.approvedBy}` : ""}
                    {job.invoiceId ? " · invoiced" : ""}
                    {job.warrantyUntil ? ` · warranty to ${formatDate(job.warrantyUntil)}` : ""}
                  </p>

                  {canManage && job.status !== "delivered" && job.status !== "cancelled" && (
                    <details className="rounded-xl border border-line bg-sand-50/60 px-2.5 py-2">
                      <summary className="cursor-pointer text-[9.5px] font-extrabold text-brand-700">
                        Update job
                      </summary>
                      <div className="mt-2 space-y-2.5">
                        {NEXT_STATUS[job.status]?.length > 0 && (
                          <ActionForm action={repairStatusAction} submitLabel="Move status" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="jobId" value={job._id} />
                            <div className="grid grid-cols-2 gap-2">
                              <select name="status" defaultValue={NEXT_STATUS[job.status][0]} className={inputClass}>
                                {NEXT_STATUS[job.status].map((status) => (
                                  <option key={status} value={status}>{status.replace(/_/g, " ")}</option>
                                ))}
                              </select>
                              <input name="note" maxLength={300} placeholder="Note" className={inputClass} />
                            </div>
                          </ActionForm>
                        )}

                        {job.status === "awaiting_approval" && (
                          <ActionForm action={approveRepairAction} submitLabel="Record approval" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="jobId" value={job._id} />
                            <div className="grid grid-cols-2 gap-2">
                              <input name="approvedBy" maxLength={90} placeholder="Who approved" className={inputClass} />
                              <input name="note" maxLength={300} placeholder="Approval note" className={inputClass} />
                            </div>
                          </ActionForm>
                        )}

                        <ActionForm action={addRepairPartAction} submitLabel="Add part" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="jobId" value={job._id} />
                          <div className="grid grid-cols-[1fr_70px_90px] gap-2">
                            <select name="productId" required className={inputClass}>
                              <option value="">Part…</option>
                              {productDocs.map((product) => (
                                <option key={product._id} value={product._id}>{product.name}</option>
                              ))}
                            </select>
                            <input name="qty" type="number" min="0.001" step="0.001" defaultValue="1" aria-label="Part quantity" className={inputClass} />
                            <input name="chargedAmount" type="number" min="0" step="0.01" placeholder="Charge" aria-label="Charged amount" className={inputClass} />
                          </div>
                        </ActionForm>

                        {(job.status === "in_progress" || job.status === "ready") && !job.invoiceId && (
                          <ActionForm action={invoiceRepairAction} submitLabel="Create invoice" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="jobId" value={job._id} />
                          </ActionForm>
                        )}

                        {job.status === "ready" && (
                          <ActionForm action={deliverRepairAction} submitLabel="Deliver item" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="jobId" value={job._id} />
                            <input name="warrantyUntil" type="date" aria-label="Warranty until" className={inputClass} />
                          </ActionForm>
                        )}
                      </div>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="New job card" description="Record the item exactly as received.">
          {canManage ? (
            <ActionForm action={createRepairJobAction} submitLabel="Create job card" pendingLabel="Creating…">
              <input type="hidden" name="businessId" value={businessId} />
              <div className="grid grid-cols-2 gap-2.5">
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Item</span>
                  <input name="itemName" required placeholder="Dell laptop 15&quot;" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Serial number</span>
                  <input name="serialNumber" maxLength={80} className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Technician</span>
                  <input name="assignedTechnician" maxLength={80} className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Customer account</span>
                  <select name="customerId" defaultValue="" className={inputClass}>
                    <option value="">Walk-in / no account</option>
                    {customers.map((customer) => (
                      <option key={customer._id} value={customer._id}>{customer.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Customer name</span>
                  <input name="customerName" maxLength={90} placeholder="If no account" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Phone</span>
                  <input name="customerPhone" maxLength={30} className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Reported problem</span>
                  <input name="reportedProblem" maxLength={500} placeholder="What the customer says" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Condition on arrival</span>
                  <input name="conditionNotes" maxLength={500} placeholder="Scratches, missing screws…" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Photo references</span>
                  <input name="photoReferences" maxLength={500} placeholder="Filenames or URLs kept outside the app" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Estimated charges</span>
                  <input name="estimatedCharges" type="number" min="0" step="0.01" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Promised date</span>
                  <input name="expectedCompletionAt" type="date" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Labour charge</span>
                  <input name="labourCharge" type="number" min="0" step="0.01" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Tax rate %</span>
                  <input name="taxRate" type="number" min="0" max="100" step="0.01" defaultValue="13" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                  <input name="notes" maxLength={500} className={inputClass} />
                </label>
              </div>
            </ActionForm>
          ) : (
            <p className="text-[10.5px] text-ink-400">Your role cannot create repair jobs.</p>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
