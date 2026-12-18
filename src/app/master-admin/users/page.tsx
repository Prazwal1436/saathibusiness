import { Suspense } from "react";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, statusBadge } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate, formatNpr, titleCase } from "@/lib/format";
import { requireMasterAdmin } from "@/server/auth";
import {
  createBusinessAdminAction,
  toggleUserStatusAction,
} from "@/server/actions/master-admin";

export default function UsersPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Users />
    </Suspense>
  );
}

const inputClass =
  "h-10 w-full rounded-xl border border-line bg-sand-50 px-3 text-[12px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Users() {
  const actor = await requireMasterAdmin();
  const { users, plans, memberships, subscriptions, businesses } = await collections();
  const [userDocs, planDocs, membershipDocs, subscriptionDocs, businessDocs] =
    await Promise.all([
      users.find().sort({ createdAt: -1 }).toArray(),
      plans.find({ status: "active" }).sort({ priceNpr: 1 }).toArray(),
      memberships.find().toArray(),
      subscriptions.find().toArray(),
      businesses.find().toArray(),
    ]);

  const planById = new Map(planDocs.map((plan) => [plan._id, plan]));
  const businessById = new Map(businessDocs.map((business) => [business._id, business]));
  const subscriptionByBusiness = new Map(
    subscriptionDocs.map((subscription) => [subscription.businessId, subscription]),
  );
  const membershipsByUser = new Map<string, typeof membershipDocs>();
  for (const membership of membershipDocs) {
    const list = membershipsByUser.get(membership.userId) ?? [];
    list.push(membership);
    membershipsByUser.set(membership.userId, list);
  }
  function workspacesFor(userId: string) {
    return (membershipsByUser.get(userId) ?? []).map((membership) => {
      const business = businessById.get(membership.businessId);
      const subscription = subscriptionByBusiness.get(membership.businessId);
      const plan = subscription ? planById.get(subscription.planId) : undefined;
      return {
        businessName: business?.name ?? "Business",
        planName: plan?.name ?? "No plan",
        status: subscription?.status ?? null,
      };
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Access
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">Users</h1>
        <p className="mt-1 text-[12px] text-muted">
          Create business admins and control who can sign in. The master admin is provisioned from
          environment variables.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <SectionCard
          title="Create a business admin"
          description="Optionally open their first business and assign a plan at the same time."
        >
          <ActionForm
            action={createBusinessAdminAction}
            submitLabel="Create business admin"
            pendingLabel="Creating…"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Full name</span>
                <input name="name" required minLength={2} placeholder="Sita Sharma" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Email</span>
                <input name="email" type="email" required placeholder="sita@shop.com" className={inputClass} />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Initial password</span>
                <input
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">
                  First business <span className="font-medium text-ink-400">(optional)</span>
                </span>
                <input name="businessName" placeholder="Sita Kirana Store" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">
                  Plan <span className="font-medium text-ink-400">(optional)</span>
                </span>
                <select name="planId" defaultValue="" className={inputClass}>
                  <option value="">No plan yet</option>
                  {planDocs.map((plan) => (
                    <option key={plan._id} value={plan._id}>
                      {plan.name} · {formatNpr(plan.priceNpr)}/{plan.interval === "monthly" ? "mo" : "yr"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-ink-400">
              <Icon name="alert" size={11} className="mt-0.5 shrink-0" />
              Share the password with the business admin through a secure channel. They sign in at
              /login. You can disable the account at any time.
            </p>
          </ActionForm>
        </SectionCard>

        <SectionCard title="All users" description={`${userDocs.length} account${userDocs.length === 1 ? "" : "s"}`}>
          {userDocs.length === 0 ? (
            <EmptyState icon="users" title="No users" body="Create the first business admin on the left." />
          ) : (
            <ul className="divide-y divide-line/70">
              {userDocs.map((user) => (
                <li key={user._id} className="flex flex-wrap items-center gap-2.5 py-2.5 first:pt-0 last:pb-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sand-100 text-[9.5px] font-extrabold text-ink-600">
                    {user.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-bold text-ink-900">
                      {user.name}
                      {user._id === actor._id && <Badge tone="brand">You</Badge>}
                    </p>
                    <p className="truncate text-[9.5px] text-ink-400">{user.email}</p>
                    {workspacesFor(user._id).length > 0 && (
                      <p className="mt-0.5 flex flex-wrap gap-1">
                        {workspacesFor(user._id).map((workspace, index) => (
                          <span
                            key={`${workspace.businessName}-${index}`}
                            className="rounded-full bg-sand-100 px-1.5 py-0.5 text-[8px] font-bold text-ink-500"
                          >
                            {workspace.businessName} · {workspace.planName}
                          </span>
                        ))}
                      </p>
                    )}
                  </div>
                  <Badge tone={user.role === "master_admin" ? "violet" : user.role === "business_admin" ? "sky" : "neutral"}>
                    {titleCase(user.role)}
                  </Badge>
                  {statusBadge(user.status)}
                  <span className="hidden w-20 text-right text-[9px] font-semibold text-ink-300 sm:block">
                    {formatDate(user.createdAt)}
                  </span>
                  {user._id !== actor._id && (
                    <form action={toggleUserStatusAction}>
                      <input type="hidden" name="userId" value={user._id} />
                      <button
                        type="submit"
                        className="rounded-lg border border-line bg-white px-2 py-1 text-[9px] font-bold text-ink-500 hover:border-ink-300 hover:text-ink-900"
                      >
                        {user.status === "active" ? "Disable" : "Enable"}
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
