import { Suspense } from "react";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate, titleCase } from "@/lib/format";
import { effectivePermissions, PERMISSIONS } from "@/lib/permissions";
import { canManageTeam, requireBusinessAccess } from "@/server/auth";
import { listBranches } from "@/server/branches";
import {
  addMemberAction,
  changeMemberRoleAction,
  removeMemberAction,
  updateMemberAccessAction,
} from "@/server/actions/business";

export default function TeamPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Team params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-10 w-full rounded-xl border border-line bg-sand-50 px-3 text-[12px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Team({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { business, membership, user } = await requireBusinessAccess(businessId);
  const canManage = canManageTeam(membership);
  const branches = await listBranches(businessId);
  const { memberships, users } = await collections();

  const membershipDocs = await memberships
    .find({ businessId })
    .sort({ createdAt: 1 })
    .toArray();
  const memberUsers = membershipDocs.length
    ? await users
        .find({ _id: { $in: membershipDocs.map((m) => m.userId) } })
        .project({ _id: 1, name: 1, email: 1, status: 1 })
        .toArray()
    : [];
  const userById = new Map(memberUsers.map((member) => [member._id, member]));

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          People
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Team &amp; access
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Members of {business.name} only. Roles decide what each person can do.
        </p>
      </div>

      {!canManage ? (
        <SectionCard title="Your membership" description="You can view your own access, but only owners and admins can manage the team.">
          <div className="flex items-center gap-3 rounded-xl bg-sand-50 p-3.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[10px] font-extrabold text-ink-600 ring-1 ring-line">
              {user.name.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <p className="text-[12px] font-bold text-ink-900">{user.name}</p>
              <p className="text-[10px] text-ink-400">{user.email}</p>
            </div>
            <Badge tone="neutral">{titleCase(membership.role)}</Badge>
          </div>
        </SectionCard>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
          <SectionCard title="Members" description={`${membershipDocs.length} member${membershipDocs.length === 1 ? "" : "s"} on this business`}>
            {membershipDocs.length === 0 ? (
              <EmptyState icon="users" title="No members" body="Add the first team member." />
            ) : (
              <ul className="divide-y divide-line/70">
                {membershipDocs.map((memberMembership) => {
                  const member = userById.get(memberMembership.userId);
                  if (!member) return null;
                  const isOwnerRow = memberMembership.role === "owner";
                  const effective = effectivePermissions(memberMembership);
                  return (
                    <li key={memberMembership._id} className="flex flex-wrap items-center gap-2.5 py-3 first:pt-0 last:pb-0">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sand-100 text-[9.5px] font-extrabold text-ink-600">
                        {member.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-[11.5px] font-bold text-ink-900">
                          {member.name}
                          {member._id === user._id && <span className="text-[8.5px] font-bold text-brand-600">(you)</span>}
                        </p>
                        <p className="truncate text-[9.5px] text-ink-400">
                          {member.email} · joined {formatDate(memberMembership.createdAt)}
                        </p>
                      </div>
                      <Badge tone={isOwnerRow ? "brand" : memberMembership.role === "admin" ? "sky" : memberMembership.role === "accountant" ? "violet" : "neutral"}>
                        {titleCase(memberMembership.role)}
                      </Badge>
                      {member.status === "disabled" && <Badge tone="red">Disabled</Badge>}

                      {!isOwnerRow && (
                        <div className="flex items-center gap-1.5">
                          <form action={changeMemberRoleAction} className="flex items-center gap-1">
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="membershipId" value={memberMembership._id} />
                            <select
                              name="role"
                              defaultValue={memberMembership.role}
                              className="h-7 rounded-lg border border-line bg-white px-1.5 text-[9px] font-bold text-ink-600"
                              aria-label={`Role for ${member.name}`}
                            >
                              <option value="admin">Admin</option>
                              <option value="staff">Staff</option>
                              <option value="accountant">Accountant</option>
                            </select>
                            <button
                              type="submit"
                              className="h-7 rounded-lg border border-line bg-white px-2 text-[8.5px] font-bold text-ink-500 hover:border-ink-300 hover:text-ink-900"
                            >
                              Save
                            </button>
                          </form>
                          <form action={removeMemberAction}>
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="membershipId" value={memberMembership._id} />
                            <button
                              type="submit"
                              aria-label={`Remove ${member.name}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-white text-ink-300 hover:border-red-200 hover:bg-red-50 hover:text-red-500"
                            >
                              <Icon name="close" size={11} />
                            </button>
                          </form>
                        </div>
                      )}

                      {!isOwnerRow && (
                        <details className="w-full basis-full">
                          <summary className="mt-1 cursor-pointer text-[9px] font-bold text-brand-600 hover:text-brand-700">
                            Access · {effective.length} permission
                            {effective.length === 1 ? "" : "s"} ·{" "}
                            {memberMembership.branchIds?.length
                              ? `${memberMembership.branchIds.length} branch${memberMembership.branchIds.length === 1 ? "" : "es"}`
                              : "all branches"}
                          </summary>
                          <ActionForm
                            action={updateMemberAccessAction}
                            submitLabel="Save access"
                            resetOnSuccess={false}
                            className="mt-2 space-y-2.5 rounded-xl border border-line bg-sand-50 p-2.5"
                            submitClassName="!px-3 !py-1.5 !text-[9px]"
                          >
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="membershipId" value={memberMembership._id} />

                            <div>
                              <p className="mb-1.5 text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-ink-400">
                                Capabilities
                              </p>
                              <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                                {PERMISSIONS.map((permission) => (
                                  <label
                                    key={permission.key}
                                    className="flex items-center gap-1 text-[9px] font-semibold text-ink-600"
                                  >
                                    <input
                                      type="checkbox"
                                      name="permissions"
                                      value={permission.key}
                                      defaultChecked={effective.includes(permission.key)}
                                      className="h-3 w-3 rounded border-line accent-brand-600"
                                    />
                                    {permission.label}
                                  </label>
                                ))}
                              </div>
                            </div>

                            <div className="border-t border-line/60 pt-2">
                              <p className="mb-1.5 text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-ink-400">
                                Branches
                              </p>
                              <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                                <label className="flex items-center gap-1 text-[9px] font-semibold text-ink-600">
                                  <input
                                    type="checkbox"
                                    name="allBranches"
                                    defaultChecked={!memberMembership.branchIds?.length}
                                    className="h-3 w-3 rounded border-line accent-brand-600"
                                  />
                                  All branches
                                </label>
                                {branches.map((branch) => (
                                  <label
                                    key={branch._id}
                                    className="flex items-center gap-1 text-[9px] font-semibold text-ink-600"
                                  >
                                    <input
                                      type="checkbox"
                                      name="branchIds"
                                      value={branch._id}
                                      defaultChecked={memberMembership.branchIds?.includes(branch._id)}
                                      className="h-3 w-3 rounded border-line accent-brand-600"
                                    />
                                    {branch.name}
                                  </label>
                                ))}
                              </div>
                            </div>
                          </ActionForm>
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Add a member" description="If they already have an account, only the role is applied.">
            <ActionForm action={addMemberAction} submitLabel="Add member" pendingLabel="Adding…">
              <input type="hidden" name="businessId" value={businessId} />
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Full name</span>
                <input name="name" required minLength={2} placeholder="Ramesh Thapa" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Email</span>
                <input name="email" type="email" required placeholder="ramesh@shop.com" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Role</span>
                <select name="role" defaultValue="staff" className={inputClass}>
                  <option value="staff">Staff</option>
                  <option value="accountant">Accountant</option>
                  <option value="admin">Admin</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">
                  Initial password <span className="font-medium text-ink-400">(new accounts only)</span>
                </span>
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  className={inputClass}
                />
              </label>
              <p className="flex items-start gap-1.5 text-[9.5px] leading-relaxed text-ink-400">
                <Icon name="shield" size={10} className="mt-0.5 shrink-0" />
                A membership only opens this business. It never grants access to another tenant.
              </p>
            </ActionForm>
          </SectionCard>
        </div>
      )}
    </div>
  );
}
