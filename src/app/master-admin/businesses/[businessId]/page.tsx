import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, statusBadge } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate, formatDateTime, formatNpr, titleCase } from "@/lib/format";
import { requireMasterAdmin } from "@/server/auth";
import { assignSubscriptionAction } from "@/server/actions/master-admin";
import { getBusinessDetail } from "@/server/queries";

export default function BusinessDetailPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BusinessDetail params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-10 w-full rounded-xl border border-line bg-sand-50 px-3 text-[12px] font-medium text-ink-950 focus:border-brand-400 focus:bg-white focus:outline-none";

async function BusinessDetail({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  await requireMasterAdmin();
  const { businessId } = await params;
  const [detail, plans] = await Promise.all([
    getBusinessDetail(businessId),
    (async () => (await collections()).plans.find().sort({ createdAt: 1 }).toArray())(),
  ]);

  if (!detail) notFound();

  const { business, subscription, plan, members } = detail;

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/master-admin/businesses"
          className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-ink-400 hover:text-ink-800"
        >
          <Icon name="arrow-right" size={11} className="rotate-180" /> All businesses
        </Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-600 text-[14px] font-extrabold text-white">
              {business.name.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <h1 className="text-[24px] font-extrabold tracking-[-0.035em] text-ink-950">
                {business.name}
              </h1>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[10.5px] font-semibold text-ink-400">
                <span className="font-mono">/{business.slug}</span>
                <span>·</span>
                <span>{business.pan ? `PAN ${business.pan}` : "PAN not set"}</span>
                <span>·</span>
                <span>Created {formatDate(business.createdAt)}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {statusBadge(business.status)}
            {statusBadge(subscription?.status ?? "no plan")}
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
          <p className="text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-ink-400">Plan</p>
          <p className="mt-2 text-[16px] font-extrabold text-ink-950">{plan?.name ?? "No plan"}</p>
          <p className="mt-0.5 text-[10.5px] font-semibold text-ink-400">
            {plan ? `${formatNpr(plan.priceNpr)} / ${plan.interval === "monthly" ? "month" : "year"}` : "Assign a plan below"}
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
          <p className="text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-ink-400">Seats</p>
          <p className="mt-2 text-[16px] font-extrabold text-ink-950 tabular">
            {members.length} / {plan?.maxUsers ?? "∞"}
          </p>
          <p className="mt-0.5 text-[10.5px] font-semibold text-ink-400">Team members on this business</p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
          <p className="text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-ink-400">Renews</p>
          <p className="mt-2 text-[16px] font-extrabold text-ink-950">
            {subscription?.renewsAt ? formatDate(subscription.renewsAt) : "Not scheduled"}
          </p>
          <p className="mt-0.5 text-[10.5px] font-semibold text-ink-400">
            {subscription ? `Started ${formatDate(subscription.startedAt)}` : "No subscription record"}
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4">
          <SectionCard
            title="Subscription"
            description="Assign or change this business's plan. Billing itself is handled outside this console."
          >
            <ActionForm
              action={assignSubscriptionAction}
              submitLabel="Save subscription"
              resetOnSuccess={false}
              className="space-y-3"
            >
              <input type="hidden" name="businessId" value={business._id} />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Plan</span>
                  <select name="planId" defaultValue={subscription?.planId ?? ""} className={inputClass}>
                    <option value="">No plan</option>
                    {plans.map((option) => (
                      <option key={option._id} value={option._id}>
                        {option.name} · {formatNpr(option.priceNpr)}/{option.interval === "monthly" ? "mo" : "yr"}
                        {option.status === "archived" ? " (archived)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Status</span>
                  <select name="status" defaultValue={subscription?.status ?? "trialing"} className={inputClass}>
                    <option value="trialing">Trialing</option>
                    <option value="active">Active</option>
                    <option value="past_due">Past due</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">
                    Renewal date <span className="font-medium text-ink-400">(optional)</span>
                  </span>
                  <input
                    type="date"
                    name="renewsAt"
                    defaultValue={
                      subscription?.renewsAt
                        ? subscription.renewsAt.toISOString().slice(0, 10)
                        : ""
                    }
                    className={inputClass}
                  />
                </label>
              </div>
            </ActionForm>
          </SectionCard>

          <SectionCard title="Team" description="Users with a membership on this business only.">
            {members.length === 0 ? (
              <EmptyState icon="users" title="No members" body="This business has no team members yet." />
            ) : (
              <ul className="divide-y divide-line/70">
                {members.map(({ membership, user }) => (
                  <li key={membership._id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sand-100 text-[9.5px] font-extrabold text-ink-600">
                      {user.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11.5px] font-bold text-ink-900">{user.name}</p>
                      <p className="truncate text-[9.5px] text-ink-400">{user.email}</p>
                    </div>
                    <Badge tone={membership.role === "owner" ? "brand" : membership.role === "admin" ? "sky" : "neutral"}>
                      {titleCase(membership.role)}
                    </Badge>
                    {user.status === "disabled" && <Badge tone="red">Disabled</Badge>}
                    <span className="hidden text-[9px] font-semibold text-ink-300 sm:block">
                      {formatDate(membership.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard title="Business profile">
            <dl className="space-y-3 text-[11px]">
              {[
                ["Legal name", business.name],
                ["Address", business.address || "Not set"],
                ["PAN", business.pan || "Not set"],
                ["Status", titleCase(business.status)],
                ["Internal ID", business._id],
                ["Updated", formatDateTime(business.updatedAt)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-4 border-b border-line/60 pb-2.5 last:border-0 last:pb-0">
                  <dt className="shrink-0 font-semibold text-ink-400">{label}</dt>
                  <dd className={`text-right font-bold text-ink-800 ${label === "Internal ID" ? "break-all font-mono text-[9.5px]" : ""}`}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </SectionCard>

          <SectionCard title="Isolation">
            <p className="flex items-start gap-2.5 text-[11px] leading-relaxed text-ink-500">
              <Icon name="shield" size={15} className="mt-0.5 shrink-0 text-brand-600" />
              This console can manage the business&apos;s plan and team, but it does not give
              unrestricted access to its financial ledger. Business records are scoped by
              membership on every request.
            </p>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
