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
import { formatDateTime } from "@/lib/format";
import { requireBusinessAccess } from "@/server/auth";
import {
  generateNotificationsAction,
  markNotificationAction,
  processOutboxAction,
  updateNotificationPrefsAction,
} from "@/server/actions/notifications";

export default function NotificationsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Notifications params={params} />
    </Suspense>
  );
}

const severityTone: Record<string, BadgeTone> = {
  info: "sky",
  warning: "amber",
  critical: "red",
};

const outboxTone: Record<string, BadgeTone> = {
  pending: "sky",
  sent: "brand",
  skipped: "neutral",
  failed: "red",
};

async function Notifications({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { business } = await requireBusinessAccess(businessId);

  const { notificationOutbox, notifications } = await collections();
  const [alerts, outbox] = await Promise.all([
    notifications.find({ businessId }).sort({ createdAt: -1 }).limit(100).toArray(),
    notificationOutbox.find({ businessId }).sort({ createdAt: -1 }).limit(50).toArray(),
  ]);

  const unread = alerts.filter((alert) => alert.status === "unread").length;
  const critical = alerts.filter((alert) => alert.severity === "critical").length;
  const queued = outbox.filter((row) => row.status === "pending").length;
  const failed = outbox.filter((row) => row.status === "failed").length;
  const prefs = business.notificationPrefs ?? { email: false, sms: false, push: false };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Notifications
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Alerts &amp; reminders
          </h1>
          <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
            Generated from real events (overdue payments, pending service bills,
            low stock, deliveries, supplier disputes, compliance dates) with one
            alert per event.
          </p>
        </div>
        <ActionForm action={generateNotificationsAction} submitLabel="Scan for alerts" pendingLabel="Scanning…" className="space-y-0" submitClassName="!px-3 !py-2 !text-[10px]">
          <input type="hidden" name="businessId" value={businessId} />
        </ActionForm>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Unread" value={unread} hint={`${alerts.length} alerts kept`} icon="bell" />
        <StatCard label="Critical" value={critical} hint="Overdue or failing" icon="alert" tone="gold" />
        <StatCard label="Queued messages" value={queued} hint="Email / SMS / push" icon="mail" tone="sky" />
        <StatCard label="Failed messages" value={failed} hint="After retries" icon="close" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <SectionCard title="Alerts" description="Newest first. Dismissing one stops it from being recreated.">
          {alerts.length === 0 ? (
            <EmptyState icon="bell" title="No alerts yet" body="Run a scan to generate reminders from current records." />
          ) : (
            <ul className="divide-y divide-line/70">
              {alerts.map((alert) => (
                <li key={alert._id} className={`space-y-1.5 py-2.5 first:pt-0 last:pb-0 ${alert.status !== "unread" ? "opacity-60" : ""}`}>
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold text-ink-800">
                        {alert.title}
                        <Badge tone={severityTone[alert.severity] ?? "neutral"}>{alert.severity}</Badge>
                        {alert.status !== "unread" && <Badge tone="neutral">{alert.status}</Badge>}
                      </p>
                      <p className="text-[9px] leading-relaxed text-ink-400">{alert.body}</p>
                      <p className="text-[8px] font-semibold text-ink-300">{formatDateTime(alert.createdAt)}</p>
                    </div>
                    <Link href={alert.href} className="text-[9px] font-extrabold text-brand-700">Open</Link>
                  </div>
                  {alert.status === "unread" && (
                    <div className="flex gap-1.5">
                      <form action={markNotificationAction}>
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="notificationId" value={alert._id} />
                        <input type="hidden" name="status" value="read" />
                        <button type="submit" className="rounded-lg border border-line bg-white px-2 py-1 text-[8.5px] font-bold text-ink-500 hover:text-ink-900">Mark read</button>
                      </form>
                      <form action={markNotificationAction}>
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="notificationId" value={alert._id} />
                        <input type="hidden" name="status" value="dismissed" />
                        <button type="submit" className="rounded-lg border border-line bg-white px-2 py-1 text-[8.5px] font-bold text-ink-500 hover:text-red-600">Dismiss</button>
                      </form>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Channels" description="In-app alerts are always on. External channels need a provider.">
            <ActionForm action={updateNotificationPrefsAction} submitLabel="Save channels" pendingLabel="Saving…" resetOnSuccess={false}>
              <input type="hidden" name="businessId" value={businessId} />
              {[
                ["email", "Email", business.email || "No business email stored"],
                ["sms", "SMS", business.phone || "No business phone stored"],
                ["push", "Push", "Device keys are managed by the app"],
              ].map(([name, label, hint]) => (
                <label key={name} className="flex items-start gap-2 rounded-xl border border-line bg-white px-3 py-2.5">
                  <input
                    type="checkbox"
                    name={name}
                    defaultChecked={Boolean(prefs[name as "email" | "sms" | "push"])}
                    className="mt-0.5 h-3.5 w-3.5 accent-brand-600"
                  />
                  <span>
                    <span className="block text-[10px] font-bold text-ink-700">{label}</span>
                    <span className="block text-[8.5px] text-ink-400">{hint}</span>
                  </span>
                </label>
              ))}
            </ActionForm>
          </SectionCard>

          <SectionCard
            title="Delivery queue"
            description="Retries back off, then fail. No provider means skipped, not fake-sent."
            action={
              <ActionForm action={processOutboxAction} submitLabel="Process" className="space-y-0" submitClassName="!px-2.5 !py-1.5 !text-[9px]">
                <input type="hidden" name="businessId" value={businessId} />
              </ActionForm>
            }
          >
            {outbox.length === 0 ? (
              <p className="text-[10px] text-ink-400">Queue is empty.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {outbox.map((row) => (
                  <li key={row._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10px] font-bold text-ink-800">
                        {row.channel} → {row.destination}
                      </p>
                      <p className="truncate text-[8.5px] font-semibold text-ink-400">
                        attempts {row.attempts}
                        {row.lastError ? ` · ${row.lastError}` : ""}
                      </p>
                    </div>
                    <Badge tone={outboxTone[row.status] ?? "neutral"}>{row.status}</Badge>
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
