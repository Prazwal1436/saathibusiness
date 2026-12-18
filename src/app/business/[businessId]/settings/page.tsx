import { Suspense } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { SectionCard, statusBadge } from "@/components/admin/Ui";
import { formatDate, titleCase } from "@/lib/format";
import { isLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { MONTH_NAMES, modelLabel } from "@/lib/modules";
import {
  canManageBusiness,
  isOwner,
  requireBusinessAccess,
} from "@/server/auth";
import {
  setBusinessStatusAction,
  updateBusinessAction,
} from "@/server/actions/business";
import {
  setLocaleAction,
  setUiModeAction,
} from "@/server/actions/preferences";

export default function SettingsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-10 w-full rounded-xl border border-line bg-sand-50 px-3 text-[12px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Settings({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { business, membership } = await requireBusinessAccess(businessId);
  const canEdit = canManageBusiness(membership);
  const owner = isOwner(membership.role);
  const cookieStore = await cookies();
  const rawLocale = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(rawLocale) ? rawLocale : "en";

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Configuration
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Business settings
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Details apply to {business.name} only. Nothing here is shared with another tenant.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <SectionCard
          title="Business profile"
          description={canEdit ? "Update the legal and contact details." : "Only owners and admins can edit these details."}
        >
          {canEdit ? (
            <ActionForm
              action={updateBusinessAction}
              submitLabel="Save changes"
              resetOnSuccess={false}
            >
              <input type="hidden" name="businessId" value={businessId} />
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Business name</span>
                <input name="name" required minLength={2} defaultValue={business.name} className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Address</span>
                <input name="address" defaultValue={business.address} placeholder="Birtamod, Jhapa" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">PAN / VAT number</span>
                <input name="pan" defaultValue={business.pan} placeholder="123456789" className={inputClass} />
              </label>
            </ActionForm>
          ) : (
            <dl className="space-y-3 text-[11px]">
              {[
                ["Name", business.name],
                ["Address", business.address || "Not set"],
                ["PAN", business.pan || "Not set"],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3 border-b border-line/60 pb-2.5 last:border-0 last:pb-0">
                  <dt className="font-semibold text-ink-400">{label}</dt>
                  <dd className="text-right font-bold text-ink-800">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Status">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11.5px] font-bold text-ink-900">{titleCase(business.status)}</p>
                <p className="mt-0.5 text-[10px] text-ink-400">Updated {formatDate(business.updatedAt)}</p>
              </div>
              {statusBadge(business.status)}
            </div>
            {owner ? (
              <form action={setBusinessStatusAction} className="mt-4">
                <input type="hidden" name="businessId" value={businessId} />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-[11px] font-bold text-ink-600 hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700"
                >
                  <Icon name="alert" size={12} />
                  {business.status === "active" ? "Suspend business" : "Reactivate business"}
                </button>
              </form>
            ) : (
              <p className="mt-4 rounded-xl bg-sand-50 px-3 py-2.5 text-[9.5px] leading-relaxed text-ink-400">
                Only an owner can suspend or reactivate this business.
              </p>
            )}
          </SectionCard>

          <SectionCard title="Record">
            <dl className="space-y-3 text-[11px]">
              {[
                ["Business ID", business._id],
                ["Slug", `/${business.slug}`],
                ["Created", formatDate(business.createdAt)],
                ["Your role", titleCase(membership.role)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-3 border-b border-line/60 pb-2.5 last:border-0 last:pb-0">
                  <dt className="shrink-0 font-semibold text-ink-400">{label}</dt>
                  <dd className={`text-right font-bold text-ink-800 ${label === "Business ID" ? "break-all font-mono text-[9px]" : ""}`}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </SectionCard>

          <SectionCard
            title="Interface"
            description="Language and how much of the workspace you see."
          >
            <form action={setLocaleAction} className="flex items-center gap-2">
              <select name="locale" defaultValue={locale} aria-label="Language" className={inputClass}>
                <option value="en">English</option>
                <option value="np">नेपाली</option>
              </select>
              <button type="submit" className="h-10 shrink-0 rounded-xl border border-line bg-white px-3 text-[10px] font-bold text-ink-600 hover:text-ink-900">
                Save language
              </button>
            </form>
            <form action={setUiModeAction} className="mt-2 flex items-center gap-2">
              <input type="hidden" name="businessId" value={businessId} />
              <select name="uiMode" defaultValue={membership.uiMode ?? "full"} aria-label="Workspace view" className={inputClass}>
                <option value="full">Full workspace</option>
                <option value="simple">Simple shopkeeper mode</option>
              </select>
              <button type="submit" className="h-10 shrink-0 rounded-xl border border-line bg-white px-3 text-[10px] font-bold text-ink-600 hover:text-ink-900">
                Save view
              </button>
            </form>
            <p className="mt-2 text-[9px] leading-relaxed text-ink-400">
              Nepali currently covers navigation and shared labels. Dates are
              shown in Nepal time; Bikram Sambat display and dark mode are not
              implemented yet.
            </p>
          </SectionCard>

          <SectionCard
            title="Operating setup"
            description="Modules, fiscal year and invoice branding."
            action={
              canEdit ? (
                <Link
                  href={`/business/${businessId}/setup`}
                  className="text-[10.5px] font-extrabold text-brand-700"
                >
                  Edit setup
                </Link>
              ) : undefined
            }
          >
            <dl className="space-y-3 text-[11px]">
              {[
                ["Operating model", modelLabel(business.category)],
                [
                  "Modules",
                  business.modules ? `${business.modules.length} active` : "All modules",
                ],
                [
                  "Fiscal year starts",
                  MONTH_NAMES[(business.fiscalYearStartMonth ?? 7) - 1],
                ],
                ["Invoice prefix", business.invoicePrefix || "Default"],
                [
                  "Setup",
                  business.onboarding?.completedAt ? "Completed" : "Not finished",
                ],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-3 border-b border-line/60 pb-2.5 last:border-0 last:pb-0">
                  <dt className="shrink-0 font-semibold text-ink-400">{label}</dt>
                  <dd className="text-right font-bold text-ink-800">{value}</dd>
                </div>
              ))}
            </dl>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
