import { Suspense } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";
import { PageSkeleton } from "@/components/admin/Loading";
import { EmptyState, statusBadge } from "@/components/admin/Ui";
import { formatDate, formatNpr } from "@/lib/format";
import { requireMasterAdmin } from "@/server/auth";
import { listBusinessesWithDetails } from "@/server/queries";

export default function BusinessesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Businesses />
    </Suspense>
  );
}

async function Businesses() {
  await requireMasterAdmin();
  const rows = await listBusinessesWithDetails();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Tenants
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Businesses
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            {rows.length} business{rows.length === 1 ? "" : "es"} · each with isolated data and its own team.
          </p>
        </div>
        <Link
          href="/master-admin/users"
          className="inline-flex items-center gap-1.5 rounded-xl bg-ink-950 px-4 py-2.5 text-[11.5px] font-extrabold text-white shadow-soft hover:bg-ink-800"
        >
          <Icon name="plus" size={13} /> New business admin
        </Link>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon="store"
              title="No businesses yet"
              body="Create a business admin from the Users page and optionally open their first business at the same time."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-sand-50 text-[9px] font-extrabold uppercase tracking-[0.12em] text-ink-400">
                  <th className="px-4 py-3 sm:px-5">Business</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Subscription</th>
                  <th className="px-4 py-3">Team</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {rows.map((row) => (
                  <tr key={row.business._id} className="transition-colors hover:bg-sand-50/70">
                    <td className="px-4 py-3.5 sm:px-5">
                      <Link href={`/master-admin/businesses/${row.business._id}`} className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-[10px] font-extrabold text-brand-700">
                          {row.business.name.slice(0, 2).toUpperCase()}
                        </span>
                        <span>
                          <span className="block text-[11.5px] font-bold text-ink-900">{row.business.name}</span>
                          <span className="block text-[9px] text-ink-400">/{row.business.slug}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-3.5">
                      {row.owners.length ? (
                        row.owners.map((owner) => (
                          <div key={owner._id}>
                            <p className="text-[11px] font-bold text-ink-800">{owner.name}</p>
                            <p className="text-[9px] text-ink-400">{owner.email}</p>
                          </div>
                        ))
                      ) : (
                        <span className="text-[10.5px] text-ink-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {row.plan ? (
                        <div>
                          <p className="text-[11px] font-bold text-ink-800">{row.plan.name}</p>
                          <p className="text-[9px] text-ink-400">
                            {formatNpr(row.plan.priceNpr)}/{row.plan.interval === "monthly" ? "mo" : "yr"}
                          </p>
                        </div>
                      ) : (
                        <span className="text-[10.5px] text-ink-400">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {row.subscription ? statusBadge(row.subscription.status) : statusBadge("no plan")}
                    </td>
                    <td className="px-4 py-3.5 text-[11px] font-bold text-ink-700 tabular">
                      {row.memberCount}
                    </td>
                    <td className="px-4 py-3.5 text-[10.5px] font-semibold text-ink-400">
                      {formatDate(row.business.createdAt)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href={`/master-admin/businesses/${row.business._id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[10px] font-bold text-ink-600 hover:border-ink-300 hover:text-ink-900"
                      >
                        Manage <Icon name="arrow-up-right" size={10} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
