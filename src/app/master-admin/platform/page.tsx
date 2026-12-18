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
import { formatDate, formatDateTime } from "@/lib/format";
import { requireMasterAdmin } from "@/server/auth";
import {
  createAnnouncementAction,
  respondSupportRequestAction,
  runMigrationsAction,
  toggleAnnouncementAction,
  updatePlatformSettingsAction,
} from "@/server/actions/platform";
import { listMigrations } from "@/server/migrations";
import { getPlatformSettings } from "@/server/platform";

export default function PlatformPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Platform />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const priorityTone: Record<string, BadgeTone> = {
  high: "red",
  normal: "sky",
  low: "neutral",
};

async function Platform() {
  const actor = await requireMasterAdmin();

  const settings = await getPlatformSettings();
  const { announcements, supportRequests } = await collections();
  const [announcementDocs, supportDocs, migrations] = await Promise.all([
    announcements.find({}).sort({ createdAt: -1 }).limit(50).toArray(),
    supportRequests.find({}).sort({ status: 1, createdAt: -1 }).limit(50).toArray(),
    listMigrations(),
  ]);

  const activeAnnouncements = announcementDocs.filter((entry) => entry.active).length;
  const openSupport = supportDocs.filter((entry) => entry.status !== "resolved").length;
  const enabledIntegrations = Object.values(settings.integrations).filter(Boolean).length;
  const appliedMigrations = migrations.filter((entry) => entry.appliedAt).length;

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Platform
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Platform administration
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Announcements, merchant support, integration switches and schema migrations.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active announcements" value={activeAnnouncements} hint={`${announcementDocs.length} stored`} icon="bell" />
        <StatCard label="Open support" value={openSupport} hint={`${supportDocs.length} requests`} icon="mail" tone="gold" />
        <StatCard label="Integrations on" value={enabledIntegrations} hint="Declared availability" icon="globe" tone="sky" />
        <StatCard label="Migrations" value={`${appliedMigrations}/${migrations.length}`} hint="Applied / total" icon="database" tone="violet" />
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-white px-4 py-3 text-[10.5px] leading-relaxed text-ink-500">
        <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
        <span>
          Master admins manage the platform, not merchant books. This console has no
          access to a business&apos;s ledgers or documents; any support access to
          confidential records must be approved by that business and is audited.
          Subscription payments (platform) are separate from merchant customer payments.
        </span>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <SectionCard title="Platform switches" description="Maintenance notice, banner, integrations and support email.">
          <ActionForm action={updatePlatformSettingsAction} submitLabel="Save settings" pendingLabel="Saving…" resetOnSuccess={false}>
            <label className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2.5 text-[10.5px] font-bold text-ink-700">
              <input type="checkbox" name="maintenanceMode" defaultChecked={settings.maintenanceMode} className="h-3.5 w-3.5 accent-brand-600" />
              Maintenance mode (shows a notice in every workspace)
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Banner message</span>
              <input name="announcementBanner" maxLength={300} defaultValue={settings.announcementBanner} placeholder="Shown at the top of every business workspace" className={inputClass} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Support email</span>
              <input name="supportEmail" type="email" maxLength={120} defaultValue={settings.supportEmail} className={inputClass} />
            </label>
            <div className="rounded-xl border border-line bg-white p-3">
              <p className="mb-2 text-[9px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                Integration availability
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  ["fonepay", "Fonepay", settings.integrations.fonepay],
                  ["irdCbms", "IRD / CBMS", settings.integrations.irdCbms],
                  ["email", "Email", settings.integrations.email],
                  ["sms", "SMS", settings.integrations.sms],
                  ["push", "Push", settings.integrations.push],
                  ["s3", "Document storage (S3)", settings.integrations.s3],
                ].map(([name, label, checked]) => (
                  <label key={String(name)} className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-600">
                    <input type="checkbox" name={String(name)} defaultChecked={Boolean(checked)} className="h-3.5 w-3.5 accent-brand-600" />
                    {label}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[8.5px] leading-relaxed text-ink-400">
                These switches record declared availability. Actual credentials and
                official approval are still required per integration.
              </p>
            </div>
          </ActionForm>
        </SectionCard>

        <SectionCard title="Publish an announcement" description="Shown in every business workspace while active.">
          <ActionForm action={createAnnouncementAction} submitLabel="Publish" pendingLabel="Publishing…">
            <input name="title" required maxLength={120} placeholder="Scheduled maintenance" className={inputClass} />
            <textarea name="body" required rows={3} maxLength={1000} placeholder="What changed, who it affects and what to do." className="w-full resize-none rounded-lg border border-line bg-sand-50 px-2.5 py-2 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none" />
            <div className="grid grid-cols-3 gap-2">
              <select name="level" defaultValue="info" className={inputClass}>
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical</option>
              </select>
              <input name="startsAt" type="date" aria-label="Starts at" className={inputClass} />
              <input name="endsAt" type="date" aria-label="Ends at" className={inputClass} />
            </div>
          </ActionForm>

          {announcementDocs.length > 0 && (
            <ul className="mt-3 divide-y divide-line/70 border-t border-line pt-2">
              {announcementDocs.slice(0, 8).map((entry) => (
                <li key={entry._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[10.5px] font-bold text-ink-800">{entry.title}</p>
                    <p className="truncate text-[8.5px] font-semibold text-ink-400">
                      {entry.level} · {formatDate(entry.createdAt)}
                      {entry.endsAt ? ` · ends ${formatDate(entry.endsAt)}` : ""}
                    </p>
                  </div>
                  <Badge tone={entry.active ? "brand" : "neutral"}>
                    {entry.active ? "active" : "hidden"}
                  </Badge>
                  <form action={toggleAnnouncementAction}>
                    <input type="hidden" name="announcementId" value={entry._id} />
                    <button type="submit" className="rounded-lg border border-line bg-white px-2 py-1 text-[8.5px] font-bold text-ink-500 hover:text-ink-900">
                      {entry.active ? "Hide" : "Show"}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Merchant support" description="Requests from business workspaces. Confidential records are not shared here.">
          {supportDocs.length === 0 ? (
            <EmptyState icon="mail" title="No support requests" body="Businesses can send them from their Support page." />
          ) : (
            <ul className="divide-y divide-line/70">
              {supportDocs.map((entry) => (
                <li key={entry._id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">
                        {entry.subject} · {entry.businessName}
                      </p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {entry.category} · {formatDateTime(entry.createdAt)}
                      </p>
                    </div>
                    <Badge tone={priorityTone[entry.priority] ?? "neutral"}>{entry.priority}</Badge>
                    <Badge tone={entry.status === "resolved" ? "brand" : entry.status === "in_progress" ? "sky" : "amber"}>
                      {entry.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <p className="rounded-lg bg-sand-50 px-2.5 py-1.5 text-[9.5px] leading-relaxed text-ink-500">{entry.message}</p>
                  {entry.response && (
                    <p className="rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-[9.5px] leading-relaxed text-brand-800">
                      Reply: {entry.response}
                    </p>
                  )}
                  <ActionForm action={respondSupportRequestAction} submitLabel="Save reply" className="space-y-2" submitClassName="!px-2.5 !py-1.5 !text-[9px]">
                    <input type="hidden" name="requestId" value={entry._id} />
                    <div className="grid grid-cols-[1fr_110px] gap-2">
                      <input name="response" maxLength={1000} defaultValue={entry.response} placeholder="Reply to the business" className={inputClass} />
                      <select name="status" defaultValue={entry.status} className={inputClass}>
                        <option value="open">Open</option>
                        <option value="in_progress">In progress</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </div>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Schema migrations" description="Version-controlled and idempotent. Applied once, recorded forever.">
          <ul className="divide-y divide-line/70">
            {migrations.map((migration) => (
              <li key={migration.id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[9.5px] font-bold text-ink-700">{migration.id}</p>
                  <p className="truncate text-[8.5px] font-semibold text-ink-400">{migration.description}</p>
                </div>
                <Badge tone={migration.appliedAt ? "brand" : "neutral"}>
                  {migration.appliedAt ? `applied ${formatDate(migration.appliedAt)}` : "pending"}
                </Badge>
              </li>
            ))}
          </ul>
          <div className="mt-3">
            <ActionForm action={runMigrationsAction} submitLabel="Run pending migrations" pendingLabel="Running…" className="space-y-0" submitClassName="!px-3 !py-2 !text-[10px]">
              <input type="hidden" name="actor" value={actor._id} />
            </ActionForm>
          </div>
          <p className="mt-2 text-[9px] leading-relaxed text-ink-400">
            Migrations backfill new fields on existing documents. They do not delete data.
          </p>
        </SectionCard>
      </div>
    </div>
  );
}
