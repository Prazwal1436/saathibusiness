import { Suspense } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { PlanFields, PlanSummary } from "@/components/admin/PlanFields";
import { EmptyState, SectionCard, statusBadge } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { requireMasterAdmin } from "@/server/auth";
import {
  savePlanAction,
  togglePlanStatusAction,
} from "@/server/actions/master-admin";

export default function PlansPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Plans />
    </Suspense>
  );
}

async function Plans() {
  await requireMasterAdmin();
  const { plans, subscriptions } = await collections();
  const [planDocs, subscriptionDocs] = await Promise.all([
    plans.find().sort({ priceNpr: 1 }).toArray(),
    subscriptions.find().toArray(),
  ]);
  const subscribersByPlan = subscriptionDocs.reduce<Record<string, number>>(
    (acc, subscription) => {
      acc[subscription.planId] = (acc[subscription.planId] ?? 0) + 1;
      return acc;
    },
    {},
  );

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Commercial
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Plans &amp; pricing
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Reusable plan tiers. Assign them to businesses from the business detail page.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <SectionCard
          title="Create a plan"
          description="Prices are whole NPR amounts. Features appear on the plan card."
        >
          <ActionForm action={savePlanAction} submitLabel="Create plan" pendingLabel="Creating…">
            <PlanFields />
          </ActionForm>
        </SectionCard>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[13.5px] font-extrabold text-ink-950">All plans</h2>
            <span className="text-[10px] font-bold text-ink-400">{planDocs.length} total</span>
          </div>

          {planDocs.length === 0 ? (
            <EmptyState
              icon="layers"
              title="No plans yet"
              body="Create your first plan on the left. Nothing is seeded automatically, so pricing stays your decision."
            />
          ) : (
            planDocs.map((plan) => (
              <div key={plan._id} className="rounded-2xl border border-line bg-white p-4 shadow-card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[13.5px] font-extrabold text-ink-950">{plan.name}</h3>
                      <span className="rounded bg-sand-100 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-ink-400">
                        {plan.code}
                      </span>
                      {statusBadge(plan.status)}
                    </div>
                    {plan.description && (
                      <p className="mt-1 text-[10.5px] leading-relaxed text-ink-400">{plan.description}</p>
                    )}
                  </div>
                  <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-1 text-[9px] font-extrabold text-brand-700">
                    {subscribersByPlan[plan._id] ?? 0} subscriber{(subscribersByPlan[plan._id] ?? 0) === 1 ? "" : "s"}
                  </span>
                </div>

                <div className="mt-3 border-t border-line/70 pt-2.5">
                  <PlanSummary plan={plan} />
                </div>

                {plan.features.length > 0 && (
                  <ul className="mt-2.5 flex flex-wrap gap-1.5">
                    {plan.features.slice(0, 6).map((feature) => (
                      <li key={feature} className="rounded-full bg-sand-50 px-2 py-1 text-[8.5px] font-bold text-ink-500 ring-1 ring-line">
                        {feature}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-3 flex items-center gap-2">
                  <Link
                    href={`/master-admin/plans/${plan._id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[9.5px] font-bold text-ink-600 hover:border-ink-300 hover:text-ink-900"
                  >
                    Edit <Icon name="arrow-up-right" size={9} />
                  </Link>
                  <form action={togglePlanStatusAction}>
                    <input type="hidden" name="planId" value={plan._id} />
                    <button
                      type="submit"
                      className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[9.5px] font-bold text-ink-500 hover:border-ink-300 hover:text-ink-900"
                    >
                      {plan.status === "active" ? "Archive" : "Activate"}
                    </button>
                  </form>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
