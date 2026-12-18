import { Suspense } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";
import { PageSkeleton } from "@/components/admin/Loading";
import { EmptyState, StatCard, statusBadge } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate, formatNpr } from "@/lib/format";
import { requireMasterAdmin } from "@/server/auth";
import { listBusinessesWithDetails } from "@/server/queries";

export default function MasterAdminPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  await requireMasterAdmin();

  const [{ users, plans, businessRequests }, rows] = await Promise.all([
    collections(),
    listBusinessesWithDetails(),
  ]);
  const [businessCount, userCount, planCount, pendingRequests] = await Promise.all([
    rows.length,
    users.countDocuments(),
    plans.countDocuments(),
    businessRequests.countDocuments({ status: "pending" }),
  ]);
  const activeSubs = rows.filter(
    (row) => row.subscription?.status === "active",
  ).length;
  const trialingSubs = rows.filter(
    (row) => row.subscription?.status === "trialing",
  ).length;
  const planRevenue = rows.reduce((sum, row) => {
    if (!row.plan || !row.subscription) return sum;
    if (row.subscription.status === "cancelled") return sum;
    return sum + row.plan.priceNpr;
  }, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Master admin
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Platform overview
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            Businesses, users, plans and subscriptions across Saathi Business.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/master-admin/users"
            className="inline-flex items-center gap-1.5 rounded-xl bg-ink-950 px-4 py-2.5 text-[11.5px] font-extrabold text-white shadow-soft hover:bg-ink-800"
          >
            <Icon name="plus" size={13} /> Create business admin
          </Link>
          <Link
            href="/master-admin/plans"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2.5 text-[11.5px] font-bold text-ink-800 shadow-soft hover:border-ink-300"
          >
            <Icon name="layers" size={13} /> Manage plans
          </Link>
        </div>
      </div>

      {pendingRequests > 0 && (
        <Link
          href="/master-admin/requests"
          className="group flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 transition-colors hover:bg-amber-100/70 sm:px-5"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-amber-600 ring-1 ring-amber-200">
            <Icon name="user-check" size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-extrabold text-amber-900">
              {pendingRequests} business request{pendingRequests === 1 ? "" : "s"} awaiting approval
            </p>
            <p className="text-[10.5px] font-semibold text-amber-700">
              Review, assign a plan, and their workspace opens online.
            </p>
          </div>
          <span className="flex shrink-0 items-center gap-1 text-[10.5px] font-extrabold text-amber-800">
            Review <Icon name="arrow-right" size={12} className="transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Businesses" value={businessCount} hint="All tenants on the platform" icon="store" />
        <StatCard label="Users" value={userCount} hint="Master admins, business admins & staff" icon="users" tone="sky" />
        <StatCard label="Active subscriptions" value={activeSubs} hint={`${trialingSubs} trialing`} icon="wallet" tone="violet" />
        <StatCard label="Plans" value={planCount} hint="Reusable pricing tiers" icon="layers" tone="gold" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <section className="rounded-2xl border border-line bg-white shadow-card">
          <div className="flex items-center justify-between border-b border-line px-4 py-3.5 sm:px-5">
            <div>
              <h2 className="text-[13.5px] font-extrabold text-ink-950">Recent businesses</h2>
              <p className="text-[10.5px] text-ink-400">Newest tenants first</p>
            </div>
            <Link
              href="/master-admin/businesses"
              className="flex items-center gap-1 text-[10.5px] font-extrabold text-brand-700 hover:text-brand-800"
            >
              View all <Icon name="arrow-right" size={11} />
            </Link>
          </div>
          {rows.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon="store"
                title="No businesses yet"
                body="Create a business admin and their first business from the Users page."
              />
            </div>
          ) : (
            <div className="divide-y divide-line/70">
              {rows.slice(0, 6).map((row) => (
                <Link
                  key={row.business._id}
                  href={`/master-admin/businesses/${row.business._id}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-sand-50 sm:px-5"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-[11px] font-extrabold text-brand-700">
                    {row.business.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-bold text-ink-900">{row.business.name}</p>
                    <p className="truncate text-[10px] text-ink-400">
                      {row.owners.map((owner) => owner.name).join(", ") || "No owner recorded"} ·{" "}
                      {row.memberCount} member{row.memberCount === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="hidden text-right sm:block">
                    <p className="text-[10.5px] font-bold text-ink-700">{row.plan?.name ?? "No plan"}</p>
                    <p className="text-[9px] text-ink-400">
                      {row.plan ? formatNpr(row.plan.priceNpr) + "/mo" : "Unassigned"}
                    </p>
                  </div>
                  <div className="hidden sm:block">
                    {statusBadge(row.subscription?.status ?? "no plan")}
                  </div>
                  <Icon name="chevron-down" size={13} className="-rotate-90 text-ink-300" />
                </Link>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-4">
          <section className="rounded-2xl border border-line bg-white p-4 shadow-card sm:p-5">
            <h2 className="text-[13.5px] font-extrabold text-ink-950">Subscription value</h2>
            <p className="mt-0.5 text-[10.5px] text-ink-400">
              Indicative monthly plan value of assigned subscriptions
            </p>
            <p className="mt-4 text-[30px] font-extrabold tracking-[-0.04em] text-ink-950 tabular">
              {formatNpr(planRevenue)}
            </p>
            <p className="mt-1 text-[10px] font-semibold text-ink-400">
              Excludes cancelled subscriptions
            </p>
            <div className="mt-4 space-y-2">
              {[
                { label: "Active", value: activeSubs, tone: "bg-brand-500" },
                { label: "Trialing", value: trialingSubs, tone: "bg-sky-400" },
                {
                  label: "Past due / cancelled",
                  value: rows.filter((row) =>
                    ["past_due", "cancelled"].includes(row.subscription?.status ?? ""),
                  ).length,
                  tone: "bg-amber-400",
                },
                {
                  label: "No subscription",
                  value: rows.filter((row) => !row.subscription).length,
                  tone: "bg-sand-300",
                },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-2.5">
                  <span className={`h-2 w-2 rounded-full ${item.tone}`} />
                  <span className="flex-1 text-[10.5px] font-semibold text-ink-500">{item.label}</span>
                  <span className="text-[10.5px] font-extrabold text-ink-900 tabular">{item.value}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-ink-950 p-4 text-white shadow-lift sm:p-5">
            <p className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.14em] text-brand-300">
              <Icon name="shield" size={11} /> Tenant isolation
            </p>
            <p className="mt-2 text-[12px] font-bold leading-snug">
              Every business lives in its own scoped workspace.
            </p>
            <p className="mt-1.5 text-[10.5px] leading-relaxed text-white/45">
              Access is resolved from memberships on the server for every request.
              A business admin can never open another tenant by changing the URL.
            </p>
          </section>

          <section className="rounded-2xl border border-line bg-white p-4 shadow-card sm:p-5">
            <h2 className="text-[13.5px] font-extrabold text-ink-950">Latest account</h2>
            {rows[0] ? (
              <>
                <p className="mt-2 text-[12px] font-bold text-ink-900">{rows[0].business.name}</p>
                <p className="text-[10px] text-ink-400">Joined {formatDate(rows[0].business.createdAt)}</p>
              </>
            ) : (
              <p className="mt-2 text-[11px] text-ink-400">Nothing yet.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
