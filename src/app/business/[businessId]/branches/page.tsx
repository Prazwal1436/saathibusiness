import { Suspense } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard } from "@/components/admin/Ui";
import { formatDate } from "@/lib/format";
import { canManageBusiness, requireBusinessAccess } from "@/server/auth";
import { ensureMainBranch, listBranches } from "@/server/branches";
import {
  saveBranchAction,
  toggleBranchStatusAction,
} from "@/server/actions/branches";

export default function BranchesPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Branches params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Branches({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);

  await ensureMainBranch(businessId);
  const branches = await listBranches(businessId);
  const canManage = canManageBusiness(membership);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Locations
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Branches
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          One main branch always exists. Your plan limits how many active branches you can add.
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_0.8fr]">
        <SectionCard title="All branches" description={`${branches.length} branch${branches.length === 1 ? "" : "es"}`}>
          {branches.length === 0 ? (
            <EmptyState icon="building" title="No branches" body="The main branch is created automatically on first visit." />
          ) : (
            <ul className="divide-y divide-line/70">
              {branches.map((branch) => (
                <li key={branch._id} className="flex flex-wrap items-center gap-2.5 py-3 first:pt-0 last:pb-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-[10px] font-extrabold text-brand-700">
                    {branch.code.slice(0, 3)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-bold text-ink-900">
                      {branch.name}
                      {branch.isMain && <Badge tone="brand">Main</Badge>}
                    </p>
                    <p className="truncate text-[9px] font-semibold text-ink-400">
                      {branch.code} · {branch.kind === "warehouse" ? "Warehouse" : "Branch"} · {branch.address || "No address"} · opened {formatDate(branch.createdAt)}
                    </p>
                  </div>
                  <Badge tone={branch.status === "active" ? "brand" : "neutral"}>
                    {branch.status === "active" ? "Active" : "Inactive"}
                  </Badge>
                  {canManage && !branch.isMain && (
                    <form action={toggleBranchStatusAction}>
                      <input type="hidden" name="businessId" value={businessId} />
                      <input type="hidden" name="branchId" value={branch._id} />
                      <button
                        type="submit"
                        className="rounded-lg border border-line bg-white px-2 py-1 text-[9px] font-bold text-ink-500 hover:border-ink-300 hover:text-ink-900"
                      >
                        {branch.status === "active" ? "Deactivate" : "Activate"}
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        {canManage ? (
          <SectionCard title="Add a branch" description="Stock, invoices and staff can be scoped to a branch.">
            <ActionForm action={saveBranchAction} submitLabel="Create branch" pendingLabel="Saving…">
              <input type="hidden" name="businessId" value={businessId} />
              <div className="grid grid-cols-2 gap-2.5">
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Branch name</span>
                  <input name="name" required minLength={2} placeholder="Birtamod outlet" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Code</span>
                  <input name="code" maxLength={8} placeholder="BTM" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Phone</span>
                  <input name="phone" placeholder="98XXXXXXXX" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Type</span>
                  <select name="kind" defaultValue="branch" className={inputClass}>
                    <option value="branch">Sales / service branch</option>
                    <option value="warehouse">Stock warehouse</option>
                  </select>
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Address</span>
                  <input name="address" placeholder="Birtamod, Jhapa" className={inputClass} />
                </label>
              </div>
            </ActionForm>
          </SectionCard>
        ) : (
          <SectionCard title="Branches" description="Only owners and admins can add branches.">
            <p className="text-[10.5px] leading-relaxed text-ink-400">
              Ask the business owner to change branch access in Team & access.
            </p>
          </SectionCard>
        )}
      </div>
    </div>
  );
}
