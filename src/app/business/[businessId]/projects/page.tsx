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
  addMilestoneAction,
  approveMilestoneAction,
  createProjectAction,
  invoiceMilestoneAction,
  recordProjectExpenseAction,
  updateProjectProgressAction,
} from "@/server/actions/projects";

export default function ProjectsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Projects params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const statusTone: Record<string, BadgeTone> = {
  planning: "neutral",
  active: "sky",
  on_hold: "amber",
  completed: "brand",
  cancelled: "red",
};

async function Projects({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);
  const canManage = canPostDocuments(membership);

  const { parties, projects } = await collections();
  const [docs, customers] = await Promise.all([
    projects.find({ businessId }).sort({ createdAt: -1 }).limit(100).toArray(),
    parties.find({ businessId, roles: "customer" }).sort({ name: 1 }).limit(300).toArray(),
  ]);

  const active = docs.filter((doc) => doc.status === "active");
  const contractTotal = docs.reduce((sum, doc) => sum + doc.contractValue, 0);
  const invoiced = docs.reduce((sum, doc) => sum + doc.invoicedAmount, 0);
  const expenses = docs.reduce((sum, doc) => sum + doc.expenseTotal, 0);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Projects
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Projects &amp; installments
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Contracts, milestones, costs and profitability for work that takes more than one day.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active projects" value={active.length} hint={`${docs.length} total`} icon="layers" />
        <StatCard label="Contract value" value={formatPaisa(contractTotal)} hint="All projects" icon="wallet" tone="gold" />
        <StatCard label="Invoiced" value={formatPaisa(invoiced)} hint="Recognised revenue" icon="receipt" tone="sky" />
        <StatCard label="Margin" value={formatPaisa(invoiced - expenses)} hint={`Expenses ${formatPaisa(expenses)}`} icon="trend" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <SectionCard
          title="Projects"
          description="Milestones are approved, then invoiced. Costs post real expense journals."
          action={<Badge tone="neutral">{docs.length} projects</Badge>}
        >
          {docs.length === 0 ? (
            <EmptyState
              icon="layers"
              title="No projects yet"
              body="Create a project with a contract value and milestone schedule."
            />
          ) : (
            <ul className="divide-y divide-line/70">
              {docs.map((doc) => {
                const margin = doc.invoicedAmount - doc.expenseTotal;
                return (
                  <li key={doc._id} className="space-y-2.5 py-3.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-bold text-ink-900">
                          {doc.name}
                          <span className="font-mono text-[9px] font-bold text-ink-400">{doc.projectNumber}</span>
                          <Badge tone={statusTone[doc.status] ?? "neutral"}>{doc.status.replace(/_/g, " ")}</Badge>
                        </p>
                        <p className="text-[9.5px] font-semibold text-ink-400">
                          {doc.customerName}
                          {doc.startDate ? ` · ${formatDate(doc.startDate)}` : ""}
                          {doc.endDate ? ` → ${formatDate(doc.endDate)}` : ""}
                          {doc.assignedStaff ? ` · ${doc.assignedStaff}` : ""}
                        </p>
                      </div>
                      <span className="text-[11px] font-extrabold text-ink-800">{formatPaisa(doc.contractValue)}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 rounded-full bg-sand-100">
                        <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${doc.progress}%` }} />
                      </div>
                      <span className="text-[9px] font-bold text-ink-500">{doc.progress}%</span>
                    </div>

                    <p className="text-[9.5px] font-semibold text-ink-400">
                      Invoiced {formatPaisa(doc.invoicedAmount)} · costs {formatPaisa(doc.expenseTotal)} ·{" "}
                      <span className={margin >= 0 ? "text-brand-700" : "text-red-600"}>margin {formatPaisa(margin)}</span>
                      {doc.budget > 0 ? ` · budget ${formatPaisa(doc.budget)}` : ""}
                    </p>

                    {doc.milestones.length > 0 && (
                      <ul className="space-y-1.5 rounded-xl bg-sand-50 px-2.5 py-2">
                        {doc.milestones.map((milestone) => (
                          <li key={milestone.milestoneId} className="flex flex-wrap items-center gap-2 text-[9.5px]">
                            <span className="min-w-0 flex-1 truncate font-bold text-ink-700">
                              {milestone.name} · {formatPaisa(milestone.amount)}
                              {milestone.dueDate ? ` · ${formatDate(milestone.dueDate)}` : ""}
                              {milestone.approvedBy ? ` · approved by ${milestone.approvedBy}` : ""}
                            </span>
                            <Badge tone={milestone.status === "invoiced" ? "brand" : milestone.status === "approved" ? "sky" : "neutral"}>
                              {milestone.status}
                            </Badge>
                            {canManage && milestone.status === "pending" && (
                              <ActionForm action={approveMilestoneAction} submitLabel="Approve" className="space-y-0" submitClassName="!px-2 !py-1 !text-[8.5px]">
                                <input type="hidden" name="businessId" value={businessId} />
                                <input type="hidden" name="projectId" value={doc._id} />
                                <input type="hidden" name="milestoneId" value={milestone.milestoneId} />
                              </ActionForm>
                            )}
                            {canManage && milestone.status === "approved" && !milestone.invoiceId && (
                              <ActionForm action={invoiceMilestoneAction} submitLabel="Invoice" className="space-y-0" submitClassName="!px-2 !py-1 !text-[8.5px]">
                                <input type="hidden" name="businessId" value={businessId} />
                                <input type="hidden" name="projectId" value={doc._id} />
                                <input type="hidden" name="milestoneId" value={milestone.milestoneId} />
                              </ActionForm>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}

                    {doc.expenses.length > 0 && (
                      <p className="text-[9px] leading-relaxed text-ink-400">
                        Latest costs:{" "}
                        {doc.expenses
                          .slice(-4)
                          .map((expense) => `${expense.description} ${formatPaisa(expense.amount)}`)
                          .join(" · ")}
                      </p>
                    )}

                    {canManage && (
                      <details className="rounded-xl border border-line bg-sand-50/60 px-2.5 py-2">
                        <summary className="cursor-pointer text-[9.5px] font-extrabold text-brand-700">
                          Manage project
                        </summary>
                        <div className="mt-2 space-y-2.5">
                          <ActionForm action={addMilestoneAction} submitLabel="Add milestone" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="projectId" value={doc._id} />
                            <div className="grid grid-cols-[1fr_90px_110px] gap-2">
                              <input name="name" required placeholder="Milestone" className={inputClass} />
                              <input name="amount" type="number" min="0.01" step="0.01" placeholder="Amount" className={inputClass} />
                              <input name="dueDate" type="date" aria-label="Milestone due date" className={inputClass} />
                            </div>
                          </ActionForm>

                          <ActionForm action={recordProjectExpenseAction} submitLabel="Record cost" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="projectId" value={doc._id} />
                            <div className="grid grid-cols-[1fr_90px_80px] gap-2">
                              <input name="description" required placeholder="Material / labour" className={inputClass} />
                              <input name="amount" type="number" min="0.01" step="0.01" placeholder="Amount" className={inputClass} />
                              <select name="method" defaultValue="cash" className={inputClass}>
                                <option value="cash">Cash</option>
                                <option value="bank">Bank</option>
                                <option value="qr">QR</option>
                                <option value="wallet">Wallet</option>
                                <option value="fonepay">Fonepay</option>
                              </select>
                            </div>
                          </ActionForm>

                          <ActionForm action={updateProjectProgressAction} submitLabel="Save progress" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="projectId" value={doc._id} />
                            <div className="grid grid-cols-2 gap-2">
                              <select name="status" defaultValue={doc.status} className={inputClass}>
                                <option value="planning">Planning</option>
                                <option value="active">Active</option>
                                <option value="on_hold">On hold</option>
                                <option value="completed">Completed</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                              <input name="progress" type="number" min="0" max="100" defaultValue={doc.progress} placeholder="Progress %" className={inputClass} />
                            </div>
                          </ActionForm>
                        </div>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="New project" description="Contract, budget and an initial milestone plan.">
          {canManage ? (
            <ActionForm action={createProjectAction} submitLabel="Create project" pendingLabel="Creating…">
              <input type="hidden" name="businessId" value={businessId} />
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Project name</span>
                <input name="name" required placeholder="Office interior fit-out" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Customer</span>
                <select name="customerId" defaultValue="" className={inputClass}>
                  <option value="">Internal / no customer</option>
                  {customers.map((customer) => (
                    <option key={customer._id} value={customer._id}>{customer.name}</option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Contract value</span>
                  <input name="contractValue" type="number" min="0" step="0.01" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Budget</span>
                  <input name="budget" type="number" min="0" step="0.01" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Start</span>
                  <input name="startDate" type="date" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Deadline</span>
                  <input name="endDate" type="date" className={inputClass} />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Deliverables</span>
                <input name="deliverables" maxLength={500} placeholder="Design, fabrication, install" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Assigned staff</span>
                <input name="assignedStaff" maxLength={200} placeholder="Names or teams" className={inputClass} />
              </label>
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold text-ink-600">Milestones</p>
                {[0, 1, 2].map((index) => (
                  <div key={index} className="grid grid-cols-[1fr_85px_105px] gap-1.5">
                    <input name="milestoneName" placeholder={index === 0 ? "Advance" : "Milestone"} className={inputClass} />
                    <input name="milestoneAmount" type="number" min="0" step="0.01" placeholder="Amount" className={inputClass} />
                    <input name="milestoneDueDate" type="date" aria-label="Milestone due date" className={inputClass} />
                  </div>
                ))}
              </div>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                <input name="notes" maxLength={500} className={inputClass} />
              </label>
            </ActionForm>
          ) : (
            <p className="text-[10.5px] text-ink-400">Your role cannot create projects.</p>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
