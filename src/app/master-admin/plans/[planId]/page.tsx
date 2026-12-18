import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { PlanFields } from "@/components/admin/PlanFields";
import { SectionCard, statusBadge } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate, formatNpr } from "@/lib/format";
import { requireMasterAdmin } from "@/server/auth";
import { savePlanAction, togglePlanStatusAction } from "@/server/actions/master-admin";

export default function PlanDetailPage({
  params,
}: {
  params: Promise<{ planId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PlanDetail params={params} />
    </Suspense>
  );
}

async function PlanDetail({ params }: { params: Promise<{ planId: string }> }) {
  await requireMasterAdmin();
  const { planId } = await params;
  const { plans, subscriptions } = await collections();
  const plan = await plans.findOne({ _id: planId });
  if (!plan) notFound();

  const subscriberCount = await subscriptions.countDocuments({ planId });

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/master-admin/plans"
          className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-ink-400 hover:text-ink-800"
        >
          <Icon name="arrow-right" size={11} className="rotate-180" /> All plans
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-[24px] font-extrabold tracking-[-0.035em] text-ink-950">{plan.name}</h1>
          {statusBadge(plan.status)}
          <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[9px] font-extrabold text-brand-700">
            {subscriberCount} subscriber{subscriberCount === 1 ? "" : "s"}
          </span>
        </div>
        <p className="mt-1 text-[11px] font-semibold text-ink-400">
          {formatNpr(plan.priceNpr)}/{plan.interval === "monthly" ? "month" : "year"} · created{" "}
          {formatDate(plan.createdAt)}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <SectionCard title="Edit plan" description="Changes apply to future assignments; existing subscriptions are not repriced automatically.">
          <ActionForm
            action={savePlanAction}
            submitLabel="Save plan"
            pendingLabel="Saving…"
            resetOnSuccess={false}
          >
            <input type="hidden" name="planId" value={plan._id} />
            <PlanFields plan={plan} />
          </ActionForm>
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Plan preview">
            <div className="rounded-2xl border border-brand-200 bg-brand-50/50 p-4">
              <div className="flex items-center justify-between">
                <p className="text-[12px] font-extrabold text-ink-950">{plan.name}</p>
                <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[8px] font-bold text-ink-400 ring-1 ring-line">
                  {plan.code}
                </span>
              </div>
              <p className="mt-2 text-[24px] font-extrabold tracking-[-0.04em] text-ink-950 tabular">
                {formatNpr(plan.priceNpr)}
                <span className="text-[10px] font-semibold text-ink-400">
                  /{plan.interval === "monthly" ? "mo" : "yr"}
                </span>
              </p>
              {plan.description && (
                <p className="mt-1 text-[10.5px] leading-relaxed text-ink-500">{plan.description}</p>
              )}
              <ul className="mt-3 space-y-1.5">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-1.5 text-[10px] font-semibold text-ink-600">
                    <Icon name="check" size={11} className="mt-0.5 shrink-0 text-brand-600" />
                    {feature}
                  </li>
                ))}
                {plan.features.length === 0 && (
                  <li className="text-[10px] text-ink-400">No features listed yet.</li>
                )}
              </ul>
            </div>
          </SectionCard>

          <SectionCard title="Lifecycle">
            <p className="text-[10.5px] leading-relaxed text-ink-400">
              Archiving hides this plan from new assignments but keeps existing subscriptions
              readable. It never deletes plan or subscription history.
            </p>
            <form action={togglePlanStatusAction} className="mt-3">
              <input type="hidden" name="planId" value={plan._id} />
              <button
                type="submit"
                className="rounded-xl border border-line bg-white px-4 py-2 text-[11px] font-bold text-ink-600 hover:border-ink-300 hover:text-ink-900"
              >
                {plan.status === "active" ? "Archive this plan" : "Activate this plan"}
              </button>
            </form>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
