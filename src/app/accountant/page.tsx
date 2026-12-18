import { Suspense } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import {
  Badge,
  EmptyState,
  SectionCard,
  StatCard,
} from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate, titleCase } from "@/lib/format";
import { effectivePermissions } from "@/lib/permissions";
import { requireUser } from "@/server/auth";
import {
  closePeriodAction,
  reopenPeriodAction,
} from "@/server/actions/accounting-periods";

export default function AccountantPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Accountant />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Accountant() {
  const user = await requireUser("/accountant");

  const {
    accountingPeriods,
    bankReconciliations,
    businesses,
    expenses,
    memberships,
    missingBillCases,
    openingStock,
    payments,
    payrollRuns,
    taxRules,
  } = await collections();

  const membershipDocs = await memberships.find({ userId: user._id }).toArray();
  const relevant = membershipDocs.filter((membership) => {
    const permissions = effectivePermissions(membership);
    return (
      membership.role === "accountant" ||
      permissions.includes("accounting") ||
      permissions.includes("financials")
    );
  });
  const businessIds = relevant.map((membership) => membership.businessId);
  const businessDocs = await businesses
    .find({ _id: { $in: businessIds } })
    .sort({ name: 1 })
    .toArray();

  const rows = await Promise.all(
    businessDocs.map(async (business) => {
      const [
        opening,
        missing,
        recon,
        unreconciled,
        payroll,
        pendingExpenses,
        unverifiedRules,
        periods,
      ] = await Promise.all([
        openingStock.countDocuments({
          businessId: business._id,
          verificationStatus: { $ne: "approved" },
          discrepancy: { $ne: 0 },
        }),
        missingBillCases.countDocuments({
          businessId: business._id,
          status: { $nin: ["resolved"] },
        }),
        bankReconciliations.countDocuments({
          businessId: business._id,
          difference: { $ne: 0 },
        }),
        payments.countDocuments({ businessId: business._id, reconciledAt: null }),
        payrollRuns.countDocuments({
          businessId: business._id,
          status: { $in: ["draft", "approved"] },
        }),
        expenses.countDocuments({
          businessId: business._id,
          status: "pending_approval",
        }),
        taxRules.countDocuments({ businessId: business._id, verified: false }),
        accountingPeriods
          .find({ businessId: business._id })
          .sort({ fromDate: -1 })
          .limit(8)
          .toArray(),
      ]);
      return {
        business,
        membership: relevant.find((membership) => membership.businessId === business._id),
        opening,
        missing,
        recon,
        unreconciled,
        payroll,
        pendingExpenses,
        unverifiedRules,
        periods,
      };
    }),
  );

  const totalFlags = rows.reduce(
    (sum, row) =>
      sum +
      row.opening +
      row.missing +
      row.recon +
      row.payroll +
      row.pendingExpenses,
    0,
  );
  const closedPeriods = rows.reduce(
    (sum, row) => sum + row.periods.filter((period) => period.status === "closed").length,
    0,
  );

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Accountant
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Accountant portal
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Businesses you are assigned to review, with their open bookkeeping
          items and period controls. Access to each business is checked again on
          every action.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Assigned businesses" value={rows.length} hint={user.name} icon="users" />
        <StatCard label="Items to review" value={totalFlags} hint="Opening, bills, bank, payroll, expenses" icon="alert" tone="gold" />
        <StatCard label="Closed periods" value={closedPeriods} hint="Locked from ordinary posting" icon="lock" tone="sky" />
        <StatCard label="Your role" value={titleCase(user.role)} hint="Platform-level account" icon="shield" tone="violet" />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon="users"
          title="No businesses assigned"
          body="A business owner invites an accountant from Team & access. Once assigned, the business appears here."
        />
      ) : (
        <div className="space-y-4">
          {rows.map((row) => (
            <SectionCard
              key={row.business._id}
              title={row.business.name}
              description={`/${row.business.slug} · your role ${titleCase(row.membership?.role ?? "accountant")}`}
              action={
                <Link
                  href={`/business/${row.business._id}`}
                  className="text-[10.5px] font-extrabold text-brand-700 hover:text-brand-800"
                >
                  Open workspace →
                </Link>
              }
            >
              <div className="flex flex-wrap gap-1.5">
                {[
                  ["Opening stock", row.opening, `/business/${row.business._id}/opening-stock`, "amber"],
                  ["Missing bills", row.missing, `/business/${row.business._id}/missing-bills`, "violet"],
                  ["Bank differences", row.recon, `/business/${row.business._id}/accounts`, "sky"],
                  ["Unreconciled payments", row.unreconciled, `/business/${row.business._id}/payments`, "neutral"],
                  ["Payroll open", row.payroll, `/business/${row.business._id}/staff`, "gold"],
                  ["Expenses to approve", row.pendingExpenses, `/business/${row.business._id}/expenses`, "amber"],
                  ["Unverified tax rules", row.unverifiedRules, `/business/${row.business._id}/tax`, "red"],
                ].map(([label, count, href, tone]) => (
                  <Link key={String(label)} href={String(href)}>
                    <Badge tone={Number(count) > 0 ? (tone as "amber") : "neutral"}>
                      {label}: {count}
                    </Badge>
                  </Link>
                ))}
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {[
                  ["Books", `/business/${row.business._id}/books`],
                  ["Trial balance", `/business/${row.business._id}/reports`],
                  ["Bikri Bivaran", `/business/${row.business._id}/bikri-bivaran`],
                  ["Kharid Bivaran", `/business/${row.business._id}/kharid-bivaran`],
                  ["Compliance", `/business/${row.business._id}/compliance`],
                ].map(([label, href]) => (
                  <Link
                    key={label}
                    href={href}
                    className="rounded-lg border border-line bg-white px-2.5 py-1 text-[9px] font-bold text-ink-500 hover:border-brand-200 hover:text-brand-700"
                  >
                    {label}
                  </Link>
                ))}
              </div>

              <div className="mt-4 grid gap-3 border-t border-line pt-3 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-[9px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                    Accounting periods
                  </p>
                  {row.periods.length === 0 ? (
                    <p className="text-[10px] text-ink-400">No periods closed yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {row.periods.map((period) => (
                        <li key={period._id} className="rounded-xl border border-line bg-white p-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[10.5px] font-bold text-ink-800">{period.label}</p>
                              <p className="text-[8.5px] font-semibold text-ink-400">
                                {formatDate(period.fromDate)} – {formatDate(period.toDate)}
                                {period.reopenedAt ? ` · reopened ${formatDate(period.reopenedAt)}` : ""}
                              </p>
                            </div>
                            <Badge tone={period.status === "closed" ? "brand" : "neutral"}>
                              {period.status}
                            </Badge>
                          </div>
                          {period.status === "closed" ? (
                            <details className="mt-2">
                              <summary className="cursor-pointer text-[8.5px] font-extrabold text-brand-700">Reopen</summary>
                              <ActionForm action={reopenPeriodAction} submitLabel="Reopen" className="mt-1.5 space-y-1.5" submitClassName="!px-2.5 !py-1 !text-[8.5px]">
                                <input type="hidden" name="businessId" value={row.business._id} />
                                <input type="hidden" name="periodId" value={period._id} />
                                <input name="reason" required maxLength={300} placeholder="Why must this period reopen?" className={inputClass} />
                              </ActionForm>
                            </details>
                          ) : (
                            <p className="mt-1 text-[8.5px] text-ink-400">
                              {period.reopenReason ? `Reason: ${period.reopenReason}` : "Reopened."}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <p className="mb-2 text-[9px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                    Close a period
                  </p>
                  <ActionForm action={closePeriodAction} submitLabel="Close period" pendingLabel="Closing…">
                    <input type="hidden" name="businessId" value={row.business._id} />
                    <input name="label" required maxLength={80} placeholder="e.g. Shrawan 2083" className={inputClass} />
                    <div className="grid grid-cols-2 gap-2">
                      <input name="fromDate" type="date" required aria-label="From" className={inputClass} />
                      <input name="toDate" type="date" required aria-label="To" className={inputClass} />
                    </div>
                    <p className="text-[8.5px] leading-relaxed text-ink-400">
                      Once closed, every new journal dated inside the range is blocked until an authorized reopen.
                    </p>
                  </ActionForm>
                </div>
              </div>
            </SectionCard>
          ))}
        </div>
      )}
    </div>
  );
}
