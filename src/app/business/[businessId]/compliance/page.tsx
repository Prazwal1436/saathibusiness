import { Suspense } from "react";
import Link from "next/link";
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
import { readEnv } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { canManageFinance, canOverride, requireBusinessAccess } from "@/server/auth";
import {
  completeComplianceEventAction,
  createComplianceEventAction,
  recordSubmissionAction,
} from "@/server/actions/compliance";
import { getComplianceChecks } from "@/server/compliance";

export default function CompliancePage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Compliance params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const checkTone: Record<string, BadgeTone> = { pass: "brand", warn: "amber", fail: "red" };

async function Compliance({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);
  const canManage = canManageFinance(membership);
  const canSubmit = canOverride(membership);

  const { complianceEvents, complianceSubmissions, taxRules } = await collections();
  const [checks, events, submissions, rules] = await Promise.all([
    getComplianceChecks(businessId),
    complianceEvents.find({ businessId, status: "open" }).sort({ dueDate: 1 }).limit(50).toArray(),
    complianceSubmissions.find({ businessId }).sort({ createdAt: -1 }).limit(30).toArray(),
    taxRules.find({ businessId }).sort({ kind: 1, effectiveFrom: -1 }).limit(100).toArray(),
  ]);

  const now = new Date();
  const failing = checks.filter((check) => check.status === "fail").length;
  const warnings = checks.filter((check) => check.status === "warn").length;
  const overdue = events.filter((event) => event.dueDate < now).length;
  const cbmsEnabled = Boolean(readEnv("IRD_CBMS_ENABLED"));

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Compliance
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Government compliance centre
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Checks over your actual records, filing reminders and verified tax notes.
          Preparing a report here is not the same as filing it with IRD.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Failing checks" value={failing} hint="Fix before filing" icon="alert" tone="gold" />
        <StatCard label="Warnings" value={warnings} hint="Needs review" icon="clock" tone="sky" />
        <StatCard label="Open reminders" value={events.length} hint={`${overdue} overdue`} icon="calendar" tone="violet" />
        <StatCard label="IRD / CBMS" value={cbmsEnabled ? "Configured" : "Not connected"} hint="No automatic filing" icon="shield" />
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3 text-[10.5px] leading-relaxed text-brand-800">
        <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
        <span>
          <strong>Prepared ≠ submitted.</strong> Saathi prepares Bikri and Kharid
          Bivaran and the VAT worksheet. Unless IRD e-billing/CBMS is authorized
          and connected, filing happens on IRD&apos;s own systems, and only what
          you record here shows an official acknowledgement.
        </span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-4">
          <SectionCard
            title="Compliance checklist"
            description="Computed from this business's records, not a generic template."
            action={<Badge tone={failing > 0 ? "red" : warnings > 0 ? "amber" : "brand"}>{checks.length} checks</Badge>}
          >
            <ul className="divide-y divide-line/70">
              {checks.map((check) => (
                <li key={check.key} className="flex flex-wrap items-start gap-2 py-2.5 first:pt-0 last:pb-0">
                  <Badge tone={checkTone[check.status] ?? "neutral"}>{check.status}</Badge>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10.5px] font-bold text-ink-800">{check.label}</p>
                    <p className="text-[9px] leading-relaxed text-ink-400">{check.detail}</p>
                  </div>
                  <Link href={check.href} className="text-[9px] font-extrabold text-brand-700 hover:text-brand-800">
                    Open
                  </Link>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard title="Filing & renewal reminders" description="Deadlines you or your accountant track.">
            {events.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No open reminders.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {events.map((event) => {
                  const isOverdue = event.dueDate < now;
                  return (
                    <li key={event._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[10.5px] font-bold text-ink-800">{event.title}</p>
                        <p className="text-[8.5px] font-semibold text-ink-400">
                          {event.category.replace(/_/g, " ")} · due {formatDate(event.dueDate)}
                          {event.notes ? ` · ${event.notes}` : ""}
                        </p>
                      </div>
                      <Badge tone={isOverdue ? "red" : "sky"}>{isOverdue ? "Overdue" : "Upcoming"}</Badge>
                      {canManage && (
                        <form action={completeComplianceEventAction}>
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="eventId" value={event._id} />
                          <button type="submit" className="rounded-lg border border-line bg-white px-2 py-1 text-[8.5px] font-bold text-ink-500 hover:text-ink-900">
                            Done
                          </button>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Official submissions" description="Only filed reports, with IRD's own reference.">
            {submissions.length === 0 ? (
              <EmptyState
                icon="shield"
                title="Nothing filed yet"
                body="Prepared registers stay here until a filing is actually made and recorded."
              />
            ) : (
              <ul className="divide-y divide-line/70">
                {submissions.map((submission) => (
                  <li key={submission._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">
                        {submission.reportType.replace(/_/g, " ")} · {formatDate(submission.periodFrom)} – {formatDate(submission.periodTo)}
                      </p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {submission.reference || "No reference"}
                        {submission.note ? ` · ${submission.note}` : ""}
                      </p>
                    </div>
                    <Badge tone={submission.status === "accepted" ? "brand" : submission.status === "rejected" ? "red" : "sky"}>
                      {submission.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4">
          {canManage ? (
            <SectionCard title="Add a reminder" description="VAT date, renewal, tax payment…">
              <ActionForm action={createComplianceEventAction} submitLabel="Add reminder" pendingLabel="Saving…">
                <input type="hidden" name="businessId" value={businessId} />
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Title</span>
                  <input name="title" required maxLength={120} placeholder="VAT return for Poush" className={inputClass} />
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Category</span>
                    <select name="category" defaultValue="vat" className={inputClass}>
                      <option value="vat">VAT filing</option>
                      <option value="tax_payment">Tax payment</option>
                      <option value="renewal">Registration renewal</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Due date</span>
                    <input name="dueDate" type="date" required className={inputClass} />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                  <input name="notes" maxLength={300} className={inputClass} />
                </label>
              </ActionForm>
            </SectionCard>
          ) : null}

          <SectionCard title="Rules assistant" description="From your stored, versioned tax rules.">
            {rules.length === 0 ? (
              <p className="text-[10.5px] leading-relaxed text-ink-400">
                No rules stored yet. Add them under{" "}
                <Link href={`/business/${businessId}/tax`} className="font-bold text-brand-700">Tax rules</Link>.
              </p>
            ) : (
              <ul className="space-y-2">
                {rules.slice(0, 8).map((rule) => (
                  <li key={rule._id} className="rounded-xl border border-line bg-white p-2.5">
                    <p className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold text-ink-800">
                      {rule.code} · {rule.name}
                      <Badge tone={rule.kind === "vat" ? "sky" : rule.kind === "tds" ? "violet" : "neutral"}>
                        {rule.kind.toUpperCase()}
                      </Badge>
                      {rule.verified ? <Badge tone="brand">Verified</Badge> : <Badge tone="amber">Unverified</Badge>}
                    </p>
                    <p className="mt-0.5 text-[9px] font-semibold text-ink-400">
                      {rule.rate}% from {formatDate(rule.effectiveFrom)}
                      {rule.source ? ` · ${rule.source}` : " · no source recorded"}
                    </p>
                    <p className="mt-1 text-[9.5px] leading-relaxed text-ink-600">
                      {rule.name} को दर {rule.rate}% हो र {formatDate(rule.effectiveFrom)} देखि लागू हुन्छ।{" "}
                      {rule.verified
                        ? "यो दर लेखापालद्वारा प्रमाणित भएको हो।"
                        : "यो दर प्रमाणित भएको छैन, कृपया लेखापालसँग जाँच गर्नुहोस्।"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          {canSubmit ? (
            <SectionCard title="Record an official submission" description="For a filing made on IRD's systems or an authorized CBMS channel.">
              <ActionForm action={recordSubmissionAction} submitLabel="Save submission" pendingLabel="Saving…">
                <input type="hidden" name="businessId" value={businessId} />
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="col-span-2 block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Report</span>
                    <select name="reportType" defaultValue="vat_return" className={inputClass}>
                      <option value="vat_return">VAT return</option>
                      <option value="bikri_bivaran">Bikri Bivaran</option>
                      <option value="kharid_bivaran">Kharid Bivaran</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Period from</span>
                    <input name="periodFrom" type="date" required className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Period to</span>
                    <input name="periodTo" type="date" required className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Status</span>
                    <select name="status" defaultValue="submitted" className={inputClass}>
                      <option value="submitted">Submitted</option>
                      <option value="accepted">Accepted by IRD</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Reference</span>
                    <input name="reference" maxLength={120} className={inputClass} />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Note</span>
                  <input name="note" maxLength={300} className={inputClass} />
                </label>
              </ActionForm>
            </SectionCard>
          ) : null}
        </div>
      </div>
    </div>
  );
}
