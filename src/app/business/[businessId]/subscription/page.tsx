import { Suspense } from "react";
import { Icon } from "@/components/Icons";
import { PageSkeleton } from "@/components/admin/Loading";
import { EmptyState, SectionCard, statusBadge } from "@/components/admin/Ui";
import { formatDate, formatNpr } from "@/lib/format";
import { requireBusinessAccess } from "@/server/auth";
import { getBusinessSubscription } from "@/server/tenancy";

export default function SubscriptionPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Subscription params={params} />
    </Suspense>
  );
}

async function Subscription({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { business } = await requireBusinessAccess(businessId);
  const { subscription, plan } = await getBusinessSubscription(businessId);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Commercial
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Subscription
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          The plan assigned to {business.name} by the Saathi platform team.
        </p>
      </div>

      {subscription?.trialEndsAt && subscription.status === "trialing" && (
        <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3.5">
          <Icon name="clock" size={16} className="mt-0.5 shrink-0 text-sky-600" />
          <div>
            <p className="text-[12.5px] font-extrabold text-sky-900">
              You&apos;re on a 7-day free trial
            </p>
            <p className="mt-0.5 text-[11px] font-semibold leading-relaxed text-sky-700">
              Your trial ends on {formatDate(subscription.trialEndsAt)}. Pick or upgrade a plan
              before then to keep everything running.
            </p>
          </div>
        </div>
      )}

      {!subscription || !plan ? (
        <EmptyState
          icon="wallet"
          title="No plan assigned yet"
          body="Your Saathi account manager assigns plans. Everything in this workspace stays usable meanwhile, and you can still manage your team and settings."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_0.9fr]">
          <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
            <div className="flex items-start justify-between gap-3 bg-ink-950 px-5 py-5 text-white">
              <div>
                <p className="text-[9px] font-extrabold uppercase tracking-[0.16em] text-brand-300">
                  Current plan
                </p>
                <h2 className="mt-1.5 text-[22px] font-extrabold tracking-[-0.03em]">{plan.name}</h2>
                <p className="mt-0.5 font-mono text-[9px] text-white/35">{plan.code}</p>
              </div>
              <div className="text-right">
                <p className="text-[22px] font-extrabold tracking-[-0.03em] tabular">
                  {formatNpr(plan.priceNpr)}
                </p>
                <p className="text-[9px] font-semibold text-white/40">
                  per {plan.interval === "monthly" ? "month" : "year"}
                </p>
              </div>
            </div>
            <div className="p-5">
              <div className="flex flex-wrap items-center gap-2">
                {statusBadge(subscription.status)}
                <span className="rounded-full bg-sand-100 px-2.5 py-1 text-[9.5px] font-bold text-ink-500">
                  {subscription.seats} seats
                </span>
                <span className="rounded-full bg-sand-100 px-2.5 py-1 text-[9.5px] font-bold text-ink-500">
                  {plan.maxBranches} branch{plan.maxBranches === 1 ? "" : "es"}
                </span>
              </div>

              {plan.description && (
                <p className="mt-3 text-[11.5px] leading-relaxed text-ink-500">{plan.description}</p>
              )}

              <ul className="mt-4 space-y-2">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-[11px] font-semibold text-ink-700">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                      <Icon name="check" size={9} />
                    </span>
                    {feature}
                  </li>
                ))}
                {plan.features.length === 0 && (
                  <li className="text-[10.5px] text-ink-400">No features listed for this plan.</li>
                )}
              </ul>
            </div>
          </div>

          <SectionCard title="Billing details">
            <dl className="space-y-3 text-[11px]">
              {[
                { label: "Status", value: statusBadge(subscription.status) },
                { label: "Started", value: formatDate(subscription.startedAt) },
                ...(subscription.trialEndsAt
                  ? [
                      {
                        label: "Trial ends",
                        value: formatDate(subscription.trialEndsAt),
                      },
                    ]
                  : []),
                {
                  label: "Renews",
                  value: subscription.renewsAt
                    ? formatDate(subscription.renewsAt)
                    : "Not scheduled",
                },
                { label: "Seats", value: String(subscription.seats) },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3 border-b border-line/60 pb-2.5 last:border-0 last:pb-0">
                  <dt className="font-semibold text-ink-400">{row.label}</dt>
                  <dd className="text-right font-bold text-ink-800">{row.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-sand-50 px-3 py-2.5 text-[9.5px] leading-relaxed text-ink-400">
              <Icon name="lock" size={11} className="mt-0.5 shrink-0" />
              Plans are changed by the platform administrator. Contact your Saathi account manager to
              upgrade, downgrade or cancel. Nothing here changes automatically.
            </p>
          </SectionCard>
        </div>
      )}
    </div>
  );
}
