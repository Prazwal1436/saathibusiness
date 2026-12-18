import { Suspense } from "react";
import Link from "next/link";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard, type BadgeTone } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDateTime } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";

export default function ActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Activity params={params} searchParams={searchParams} />
    </Suspense>
  );
}

interface ActivityRow {
  id: string;
  at: Date;
  kind: string;
  title: string;
  detail: string;
  actorId: string;
  href?: string;
}

const kindTone: Record<string, BadgeTone> = {
  Access: "violet",
  Audit: "neutral",
  "Invoice correction": "red",
  "Purchase return": "amber",
  Stock: "sky",
  "Opening stock": "sky",
  "Missing bill": "amber",
  Payroll: "brand",
  Period: "violet",
  Document: "neutral",
  Expense: "amber",
  Network: "sky",
};

async function Activity({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  const { businessId } = await params;
  const { kind } = await searchParams;
  await requireBusinessAccess(businessId);

  const {
    accountingPeriods,
    audit,
    documents,
    expenses,
    memberships,
    missingBillCases,
    openingStock,
    payrollRuns,
    purchases,
    sales,
    sharedInvoices,
    stockMovements,
    users,
  } = await collections();

  const [
    membershipDocs,
    auditDocs,
    saleDocs,
    purchaseDocs,
    movementDocs,
    openingDocs,
    caseDocs,
    payrollDocs,
    periodDocs,
    documentDocs,
    expenseDocs,
    shareDocs,
  ] = await Promise.all([
    memberships.find({ businessId }).toArray(),
    audit.find({ businessId }).sort({ createdAt: -1 }).limit(100).toArray(),
    sales.find({ businessId, status: "void" }).sort({ voidedAt: -1 }).limit(50).toArray(),
    purchases.find({ businessId, kind: "return" }).sort({ date: -1 }).limit(50).toArray(),
    stockMovements
      .find({
        businessId,
        type: { $in: ["adjustment", "transfer_in", "transfer_out", "damage", "expiry"] },
      })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray(),
    openingStock.find({ businessId }).sort({ createdAt: -1 }).limit(50).toArray(),
    missingBillCases.find({ businessId }).sort({ updatedAt: -1 }).limit(50).toArray(),
    payrollRuns.find({ businessId }).sort({ createdAt: -1 }).limit(30).toArray(),
    accountingPeriods.find({ businessId }).sort({ fromDate: -1 }).limit(30).toArray(),
    documents.find({ businessId }).sort({ updatedAt: -1 }).limit(50).toArray(),
    expenses
      .find({ businessId, status: { $in: ["posted", "rejected"] } })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray(),
    sharedInvoices
      .find({
        $or: [{ supplierBusinessId: businessId }, { retailerBusinessId: businessId }],
        status: { $in: ["accepted", "disputed"] },
      })
      .sort({ respondedAt: -1 })
      .limit(30)
      .toArray(),
  ]);

  const rows: ActivityRow[] = [];

  for (const membership of membershipDocs) {
    for (const entry of membership.history ?? []) {
      rows.push({
        id: `${membership._id}-${entry.at.getTime()}`,
        at: entry.at,
        kind: "Access",
        title: entry.action.replace(/_/g, " "),
        detail: `${entry.before || "none"} → ${entry.after || "none"}${entry.note ? ` · ${entry.note}` : ""}`,
        actorId: entry.actorUserId,
        href: `/business/${businessId}/team`,
      });
    }
  }

  for (const event of auditDocs) {
    rows.push({
      id: event._id,
      at: event.createdAt,
      kind: "Audit",
      title: event.action,
      detail: `${event.targetType} · ${event.targetId}`,
      actorId: event.actorUserId,
    });
  }

  for (const sale of saleDocs) {
    if (!sale.voidedAt) continue;
    rows.push({
      id: `${sale._id}-void`,
      at: sale.voidedAt,
      kind: "Invoice correction",
      title: `Voided ${sale.invoiceNumber}`,
      detail: `${sale.creditNoteNumber ?? ""} · ${sale.voidReason ?? "No reason"}`,
      actorId: sale.voidedBy ?? sale.createdBy,
      href: `/business/${businessId}/sales/${sale._id}`,
    });
  }

  for (const purchase of purchaseDocs) {
    rows.push({
      id: `${purchase._id}-return`,
      at: purchase.date,
      kind: "Purchase return",
      title: purchase.invoiceNumber,
      detail: `${purchase.supplierName} · ${formatPaisa(purchase.total)}`,
      actorId: purchase.createdBy,
      href: `/business/${businessId}/purchases`,
    });
  }

  for (const movement of movementDocs) {
    rows.push({
      id: movement._id,
      at: movement.createdAt,
      kind: "Stock",
      title: `${movement.type.replace(/_/g, " ")} · ${movement.productName}`,
      detail: `${movement.qty > 0 ? "+" : ""}${movement.qty} · ${movement.note || "No note"}`,
      actorId: movement.createdBy,
      href: `/business/${businessId}/inventory`,
    });
  }

  for (const entry of openingDocs) {
    for (const review of entry.reviewLog) {
      rows.push({
        id: `${entry._id}-${review.at.getTime()}`,
        at: review.at,
        kind: "Opening stock",
        title: `${review.action.replace(/_/g, " ")} · ${entry.reference}`,
        detail: review.note || entry.productName,
        actorId: review.actorUserId,
        href: `/business/${businessId}/opening-stock`,
      });
    }
  }

  for (const entry of caseDocs) {
    for (const log of entry.caseLog) {
      rows.push({
        id: `${entry._id}-${log.at.getTime()}`,
        at: log.at,
        kind: "Missing bill",
        title: `${log.action.replace(/_/g, " ")} · ${entry.reference}`,
        detail: log.note || entry.productName,
        actorId: log.actorUserId,
        href: `/business/${businessId}/missing-bills`,
      });
    }
  }

  for (const run of payrollDocs) {
    if (run.approvedAt) {
      rows.push({
        id: `${run._id}-approved`,
        at: run.approvedAt,
        kind: "Payroll",
        title: `Payroll ${run.period} approved`,
        detail: `Net ${formatPaisa(run.totalNet)} · TDS ${formatPaisa(run.totalTds)}`,
        actorId: run.approvedBy,
        href: `/business/${businessId}/staff`,
      });
    }
    if (run.paidAt) {
      rows.push({
        id: `${run._id}-paid`,
        at: run.paidAt,
        kind: "Payroll",
        title: `Payroll ${run.period} paid`,
        detail: `${run.lines.length} staff · ${formatPaisa(run.totalNet)}`,
        actorId: run.createdBy,
        href: `/business/${businessId}/staff`,
      });
    }
  }

  for (const period of periodDocs) {
    if (period.closedAt) {
      rows.push({
        id: `${period._id}-closed`,
        at: period.closedAt,
        kind: "Period",
        title: `Closed ${period.label}`,
        detail: `${period.status === "closed" ? "Locked" : "Reopened"} · postings blocked inside`,
        actorId: period.closedBy,
        href: `/accountant`,
      });
    }
    if (period.reopenedAt) {
      rows.push({
        id: `${period._id}-reopened`,
        at: period.reopenedAt,
        kind: "Period",
        title: `Reopened ${period.label}`,
        detail: period.reopenReason || "No reason recorded",
        actorId: period.reopenedBy,
        href: `/accountant`,
      });
    }
  }

  for (const document of documentDocs) {
    for (const entry of document.audit) {
      if (entry.action === "downloaded") continue;
      rows.push({
        id: `${document._id}-${entry.at.getTime()}-${entry.action}`,
        at: entry.at,
        kind: "Document",
        title: `${entry.action} · ${document.title}`,
        detail: entry.note,
        actorId: entry.actorUserId,
        href: `/business/${businessId}/documents`,
      });
    }
  }

  for (const expense of expenseDocs) {
    if (!expense.approvedAt) continue;
    rows.push({
      id: `${expense._id}-decision`,
      at: expense.approvedAt,
      kind: "Expense",
      title: `${expense.status} · ${expense.description}`,
      detail: `${formatPaisa(expense.amount)} · ${expense.category}${expense.rejectionReason ? ` · ${expense.rejectionReason}` : ""}`,
      actorId: expense.approvedBy,
      href: `/business/${businessId}/expenses`,
    });
  }

  for (const share of shareDocs) {
    if (!share.respondedAt) continue;
    rows.push({
      id: `${share._id}-response`,
      at: share.respondedAt,
      kind: "Network",
      title: `${share.status} · ${share.saleNumber}`,
      detail: `${share.supplierName} → shared invoice${share.disputeNote ? ` · ${share.disputeNote}` : ""}`,
      actorId: share.respondedBy,
      href: `/business/${businessId}/network`,
    });
  }

  const actorIds = [...new Set(rows.map((row) => row.actorId).filter(Boolean))];
  const actorDocs = actorIds.length
    ? await users
        .find({ _id: { $in: actorIds } })
        .project({ _id: 1, name: 1 })
        .toArray()
    : [];
  const nameById = new Map(actorDocs.map((actor) => [actor._id, actor.name]));
  const actorName = (id: string) => nameById.get(id) ?? (id ? "Team member" : "System");

  const kinds = [...new Set(rows.map((row) => row.kind))].sort();
  const filtered = (kind ? rows.filter((row) => row.kind === kind) : rows)
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 200);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Activity
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Business activity &amp; audit history
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Who changed what, from the append-only logs each module keeps: access
          changes, invoice corrections, stock adjustments, reconciliations,
          payroll, period locks and document events.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Events" value={rows.length} hint="In the last 200 shown" icon="clock" />
        <StatCard label="Access changes" value={rows.filter((row) => row.kind === "Access").length} hint="Roles and permissions" icon="users" tone="sky" />
        <StatCard label="Corrections" value={rows.filter((row) => row.kind === "Invoice correction").length} hint="Voids with credit notes" icon="alert" tone="gold" />
        <StatCard label="Period locks" value={rows.filter((row) => row.kind === "Period").length} hint="Closed or reopened" icon="lock" tone="violet" />
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Link
          href={`/business/${businessId}/activity`}
          className={`rounded-lg px-2.5 py-1.5 text-[9.5px] font-bold ${!kind ? "bg-ink-950 text-white" : "border border-line bg-white text-ink-500"}`}
        >
          All
        </Link>
        {kinds.map((entry) => (
          <Link
            key={entry}
            href={`/business/${businessId}/activity?kind=${encodeURIComponent(entry)}`}
            className={`rounded-lg px-2.5 py-1.5 text-[9.5px] font-bold ${kind === entry ? "bg-ink-950 text-white" : "border border-line bg-white text-ink-500"}`}
          >
            {entry}
          </Link>
        ))}
      </div>

      <SectionCard title="Timeline" description="Newest first.">
        {filtered.length === 0 ? (
          <EmptyState icon="clock" title="No activity yet" body="Actions across the workspace will appear here." />
        ) : (
          <ul className="divide-y divide-line/70">
            {filtered.map((row) => (
              <li key={row.id} className="flex flex-wrap items-start gap-2 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold text-ink-800">
                    {row.title}
                    <Badge tone={kindTone[row.kind] ?? "neutral"}>{row.kind}</Badge>
                  </p>
                  <p className="text-[8.5px] font-semibold text-ink-400">
                    {actorName(row.actorId)} · {row.detail}
                  </p>
                </div>
                <span className="shrink-0 text-[8.5px] font-semibold text-ink-300">
                  {formatDateTime(row.at)}
                </span>
                {row.href && (
                  <Link href={row.href} className="text-[8.5px] font-bold text-brand-700">
                    Open
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <p className="text-[9px] leading-relaxed text-ink-400">
        Platform-level audit entries are kept separately and are not visible inside
        a business. Older events recorded before business scoping may not appear here.
      </p>
    </div>
  );
}
