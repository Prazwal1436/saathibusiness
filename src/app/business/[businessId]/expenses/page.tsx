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
import {
  canManageFinance,
  canOverride,
  requireBusinessAccess,
} from "@/server/auth";
import {
  approveExpenseAction,
  createExpenseAction,
  createRecurringExpenseAction,
  postRecurringExpensesAction,
  rejectExpenseAction,
  toggleRecurringExpenseAction,
} from "@/server/actions/expenses";

export default function ExpensesPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Expenses params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const CATEGORIES = [
  "Rent",
  "Electricity",
  "Internet",
  "Transportation",
  "Salaries",
  "Maintenance",
  "Office supplies",
  "Marketing",
  "Professional fees",
  "Other",
];

const statusTone: Record<string, BadgeTone> = {
  pending_approval: "amber",
  approved: "sky",
  rejected: "red",
  posted: "brand",
};

async function Expenses({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);
  const canRecord = canManageFinance(membership);
  const canApprove = canOverride(membership);

  const { branches, expenses, projects, recurringExpenses } = await collections();
  const [docs, templates, branchDocs, projectDocs] = await Promise.all([
    expenses.find({ businessId }).sort({ date: -1 }).limit(100).toArray(),
    recurringExpenses.find({ businessId }).sort({ nextDueAt: 1 }).limit(50).toArray(),
    branches.find({ businessId }).sort({ isMain: -1, name: 1 }).toArray(),
    projects.find({ businessId }).sort({ createdAt: -1 }).limit(100).toArray(),
  ]);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const postedThisMonth = docs
    .filter((doc) => doc.status === "posted" && doc.date >= monthStart)
    .reduce((sum, doc) => sum + doc.amount, 0);
  const pending = docs.filter((doc) => doc.status === "pending_approval");
  const pendingValue = pending.reduce((sum, doc) => sum + doc.amount, 0);
  const recurringMonthly = templates
    .filter((template) => template.active)
    .reduce(
      (sum, template) =>
        sum +
        template.amount *
          (template.frequency === "weekly"
            ? 4.33
            : template.frequency === "monthly"
              ? 1
              : template.frequency === "quarterly"
                ? 1 / 3
                : 1 / 12),
      0,
    );

  const branchName = (id: string | null) =>
    id ? branchDocs.find((branch) => branch._id === id)?.name ?? "Branch" : "All locations";
  const projectName = (id: string | null) =>
    id ? projectDocs.find((project) => project._id === id)?.name ?? "Project" : "";

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Expenses
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Income &amp; expenses{" "}
          <span className="font-np text-[18px] font-bold text-ink-500">आम्दानी तथा खर्च</span>
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Operational costs only. Sales revenue already posted from invoices is never re-entered here.
          Large expenses wait for approval before anything reaches the books.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Posted this month" value={formatPaisa(postedThisMonth)} hint="Operating costs" icon="calculator" />
        <StatCard label="Awaiting approval" value={pending.length} hint={formatPaisa(pendingValue)} icon="clock" tone="gold" />
        <StatCard label="Recurring / month" value={formatPaisa(recurringMonthly)} hint="Active schedules" icon="refresh" tone="sky" />
        <StatCard label="Records" value={docs.length} hint="Last 100 shown" icon="file" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-4">
          {pending.length > 0 && (
            <SectionCard title="Waiting for approval" description="Nothing is posted until an approver decides.">
              <ul className="divide-y divide-line/70">
                {pending.map((doc) => (
                  <li key={doc._id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-bold text-ink-900">
                          {doc.description}
                        </p>
                        <p className="text-[9px] font-semibold text-ink-400">
                          {doc.category} · {branchName(doc.branchId)} · {formatDate(doc.date)}
                          {doc.projectId ? ` · ${projectName(doc.projectId)}` : ""}
                        </p>
                      </div>
                      <span className="text-[11px] font-extrabold text-ink-800">{formatPaisa(doc.amount)}</span>
                    </div>
                    {canApprove && (
                      <div className="flex flex-wrap gap-2">
                        <ActionForm action={approveExpenseAction} submitLabel="Approve & post" className="space-y-0" submitClassName="!px-2.5 !py-1.5 !text-[9px]">
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="expenseId" value={doc._id} />
                        </ActionForm>
                        <ActionForm action={rejectExpenseAction} submitLabel="Reject" className="flex items-center gap-1.5" submitClassName="!px-2.5 !py-1.5 !text-[9px]">
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="expenseId" value={doc._id} />
                          <input name="reason" maxLength={300} placeholder="Reason" className="h-7 rounded-lg border border-line bg-white px-2 text-[9px] font-semibold" />
                        </ActionForm>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}

          <SectionCard
            title="Expense register"
            description="Categorised costs with branch, project and receipt references."
            action={<Badge tone="neutral">{docs.length} shown</Badge>}
          >
            {docs.length === 0 ? (
              <EmptyState icon="calculator" title="No expenses" body="Record rent, utilities, transport or supplies with the form beside this card." />
            ) : (
              <ul className="divide-y divide-line/70">
                {docs.map((doc) => (
                  <li key={doc._id} className="flex flex-wrap items-center gap-2 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">
                        {doc.description}
                      </p>
                      <p className="truncate text-[8.5px] font-semibold text-ink-400">
                        {doc.category} · {formatDate(doc.date)} · {branchName(doc.branchId)} · {doc.method}
                        {doc.projectId ? ` · ${projectName(doc.projectId)}` : ""}
                        {doc.receiptReference ? ` · receipt: ${doc.receiptReference}` : ""}
                        {doc.rejectionReason ? ` · rejected: ${doc.rejectionReason}` : ""}
                      </p>
                    </div>
                    <span className="text-[10.5px] font-extrabold text-ink-800">{formatPaisa(doc.amount)}</span>
                    <Badge tone={statusTone[doc.status] ?? "neutral"}>{doc.status.replace(/_/g, " ")}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard title="Record an expense" description="Goes for approval at NPR 10,000 or more.">
            {canRecord ? (
              <ActionForm action={createExpenseAction} submitLabel="Save expense" pendingLabel="Saving…">
                <input type="hidden" name="businessId" value={businessId} />
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Category</span>
                    <select name="category" defaultValue="Rent" className={inputClass}>
                      {CATEGORIES.map((category) => (
                        <option key={category} value={category}>{category}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Amount</span>
                    <input name="amount" type="number" min="0.01" step="0.01" required className={inputClass} />
                  </label>
                  <label className="col-span-2 block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Description</span>
                    <input name="description" required maxLength={160} placeholder="Shop rent for Poush" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Paid by</span>
                    <select name="method" defaultValue="cash" className={inputClass}>
                      <option value="cash">Cash</option>
                      <option value="bank">Bank</option>
                      <option value="qr">QR</option>
                      <option value="wallet">Wallet</option>
                      <option value="fonepay">Fonepay</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Date</span>
                    <input name="date" type="date" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Branch</span>
                    <select name="branchId" defaultValue="" className={inputClass}>
                      <option value="">All / head office</option>
                      {branchDocs.map((branch) => (
                        <option key={branch._id} value={branch._id}>{branch.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Project</span>
                    <select name="projectId" defaultValue="" className={inputClass}>
                      <option value="">No project</option>
                      {projectDocs.map((project) => (
                        <option key={project._id} value={project._id}>{project.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="col-span-2 block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Receipt reference</span>
                    <input name="receiptReference" maxLength={300} placeholder="Bill no., photo filename or link" className={inputClass} />
                  </label>
                </div>
              </ActionForm>
            ) : (
              <p className="text-[10.5px] text-ink-400">Your role cannot record expenses.</p>
            )}
          </SectionCard>

          <SectionCard
            title="Recurring expenses"
            description="Rent, internet, salaries: post when due."
            action={
              <ActionForm action={postRecurringExpensesAction} submitLabel="Post due" className="space-y-0" submitClassName="!px-2.5 !py-1.5 !text-[9px]">
                <input type="hidden" name="businessId" value={businessId} />
              </ActionForm>
            }
          >
            {templates.length === 0 ? (
              <p className="text-[10px] text-ink-400">No recurring expenses yet.</p>
            ) : (
              <ul className="mb-3 divide-y divide-line/70">
                {templates.map((template) => (
                  <li key={template._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">{template.description}</p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {template.category} · {formatPaisa(template.amount)} · {template.frequency} · next {formatDate(template.nextDueAt)}
                      </p>
                    </div>
                    <Badge tone={template.active ? "brand" : "neutral"}>
                      {template.active ? "Active" : "Paused"}
                    </Badge>
                    {canRecord && (
                      <form action={toggleRecurringExpenseAction}>
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="templateId" value={template._id} />
                        <input type="hidden" name="active" value={template.active ? "" : "on"} />
                        <button type="submit" className="rounded-lg border border-line bg-white px-2 py-1 text-[8.5px] font-bold text-ink-500 hover:text-ink-900">
                          {template.active ? "Pause" : "Resume"}
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {canRecord && (
              <div className="rounded-xl border border-line bg-sand-50 p-3">
                <ActionForm action={createRecurringExpenseAction} submitLabel="Schedule" pendingLabel="Saving…">
                  <input type="hidden" name="businessId" value={businessId} />
                  <div className="grid grid-cols-2 gap-2">
                    <input name="description" required maxLength={160} placeholder="Monthly internet" className={inputClass} />
                    <input name="amount" type="number" min="0.01" step="0.01" required placeholder="Amount" className={inputClass} />
                    <select name="category" defaultValue="Internet" className={inputClass}>
                      {CATEGORIES.map((category) => (
                        <option key={category} value={category}>{category}</option>
                      ))}
                    </select>
                    <select name="method" defaultValue="cash" className={inputClass}>
                      <option value="cash">Cash</option>
                      <option value="bank">Bank</option>
                      <option value="qr">QR</option>
                      <option value="wallet">Wallet</option>
                      <option value="fonepay">Fonepay</option>
                    </select>
                    <select name="frequency" defaultValue="monthly" className={inputClass}>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                      <option value="quarterly">Quarterly</option>
                      <option value="yearly">Yearly</option>
                    </select>
                    <input name="nextDueAt" type="date" aria-label="Next due date" className={inputClass} />
                  </div>
                </ActionForm>
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
