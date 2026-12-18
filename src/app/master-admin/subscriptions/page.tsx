import { Suspense } from "react";
import Link from "next/link";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard, statusBadge } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireMasterAdmin } from "@/server/auth";

export default function SubscriptionsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Subscriptions />
    </Suspense>
  );
}

async function Subscriptions() {
  await requireMasterAdmin();
  const { subscriptions, plans, businesses, memberships, users } = await collections();

  const [subscriptionDocs, planDocs, businessDocs, ownerMemberships, userDocs] =
    await Promise.all([
      subscriptions.find().sort({ createdAt: -1 }).limit(1000).toArray(),
      plans.find().toArray(),
      businesses.find().toArray(),
      memberships.find({ role: "owner" }).toArray(),
      users.find().sort({ createdAt: -1 }).limit(2000).toArray(),
    ]);

  const planById = new Map(planDocs.map((plan) => [plan._id, plan]));
  const businessById = new Map(businessDocs.map((business) => [business._id, business]));
  const userById = new Map(userDocs.map((user) => [user._id, user]));
  const ownerByBusiness = new Map(ownerMemberships.map((membership) => [membership.businessId, membership.userId]));

  const rows = subscriptionDocs
    .map((subscription) => {
      const business = businessById.get(subscription.businessId);
      const plan = planById.get(subscription.planId);
      const ownerId = ownerByBusiness.get(subscription.businessId);
      const owner = ownerId ? userById.get(ownerId) : undefined;
      if (!business) return null;
      return { subscription, business, plan: plan ?? null, owner: owner ?? null };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  const active = rows.filter((row) => row.subscription.status === "active");
  const trialing = rows.filter((row) => row.subscription.status === "trialing");
  const mrr = active.reduce((sum, row) => sum + (row.plan?.priceNpr ?? 0), 0);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Commercial
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Subscriptions
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Every account and business with its plan, status and trial end. Open a business to change its plan.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Subscriptions" value={rows.length} hint="With a business" icon="wallet" />
        <StatCard label="Active" value={active.length} hint="Paying plans" icon="check-circle" tone="brand" />
        <StatCard label="Trialing" value={trialing.length} hint="7-day starter trial" icon="clock" tone="sky" />
        <StatCard label="Monthly revenue" value={formatPaisa(mrr * 100)} hint="Active plans, monthly" icon="trend" tone="gold" />
      </div>

      <SectionCard title="All subscriptions" description="Newest first. Trial end comes from the registration trial.">
        {rows.length === 0 ? (
          <EmptyState icon="wallet" title="No subscriptions yet" body="They appear when a business registers or an admin assigns a plan." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[11px]">
              <thead>
                <tr className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                  <th className="pb-2">Business</th>
                  <th className="pb-2">Owner account</th>
                  <th className="pb-2">Plan</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2 text-right">Seats</th>
                  <th className="pb-2 text-right">Price</th>
                  <th className="pb-2">Trial ends</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {rows.map((row) => (
                  <tr key={row.subscription._id}>
                    <td className="py-2.5 pr-2">
                      <Link
                        href={`/master-admin/businesses/${row.business._id}`}
                        className="font-bold text-ink-900 hover:text-brand-700"
                      >
                        {row.business.name}
                      </Link>
                      <p className="text-[8.5px] font-semibold text-ink-400">/{row.business.slug}</p>
                    </td>
                    <td className="py-2.5 pr-2">
                      {row.owner ? (
                        <>
                          <p className="font-bold text-ink-800">{row.owner.name}</p>
                          <p className="text-[8.5px] font-semibold text-ink-400">{row.owner.email}</p>
                        </>
                      ) : (
                        <span className="text-ink-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 font-semibold text-ink-700">{row.plan?.name ?? "No plan"}</td>
                    <td className="py-2.5 pr-2">{statusBadge(row.subscription.status)}</td>
                    <td className="py-2.5 text-right font-semibold text-ink-600">{row.subscription.seats}</td>
                    <td className="py-2.5 text-right font-bold text-ink-800">
                      {row.plan ? formatPaisa(row.plan.priceNpr * 100) : "—"}
                    </td>
                    <td className="py-2.5">
                      {row.subscription.trialEndsAt ? (
                        <Badge tone="sky">{formatDate(row.subscription.trialEndsAt)}</Badge>
                      ) : (
                        <span className="text-[9px] font-semibold text-ink-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
