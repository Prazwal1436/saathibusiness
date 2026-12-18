import { Suspense } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { SectionCard } from "@/components/admin/Ui";
import { MONTH_NAMES, MODULES, OPERATING_MODELS } from "@/lib/modules";
import { canManageBusiness, requireBusinessAccess } from "@/server/auth";
import { completeSetupAction } from "@/server/actions/onboarding";

export default function SetupPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Setup params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-10 w-full rounded-xl border border-line bg-sand-50 px-3 text-[12px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";
const labelClass =
  "mb-1.5 block text-[10.5px] font-bold text-ink-600";
const hintClass = "mt-1 block text-[9.5px] leading-relaxed text-ink-400";

async function Setup({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { business, membership } = await requireBusinessAccess(businessId);
  const canEdit = canManageBusiness(membership);

  if (!canEdit) {
    return (
      <SectionCard
        title="Business setup"
        description="Your role cannot change these settings."
      >
        <p className="text-[11px] leading-relaxed text-ink-500">
          Ask the business owner to grant you the “Business settings”
          permission in{" "}
          <Link
            href={`/business/${businessId}/team`}
            className="font-bold text-brand-700"
          >
            Team &amp; access
          </Link>
          .
        </p>
      </SectionCard>
    );
  }

  const activeModules = business.modules ?? MODULES.map((module) => module.key);
  const panVatStatus =
    business.panVatStatus ?? (business.pan ? "pan" : "unregistered");
  const done = Boolean(business.onboarding?.completedAt);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Onboarding
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Set up {business.name}
        </h1>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">
          A few plain questions so the workspace only shows what you actually
          use. You can change everything later in Settings.
        </p>
      </div>

      {!done && (
        <div className="rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3 text-[11px] font-semibold leading-relaxed text-brand-800">
          Nothing is blocked while you finish this. Filling it in now keeps the
          menus and reports relevant from day one.
        </div>
      )}

      <ActionForm
        action={completeSetupAction}
        submitLabel={done ? "Save setup" : "Save & open workspace"}
        pendingLabel="Saving…"
        resetOnSuccess={false}
        className="space-y-5"
        submitClassName="!py-3"
      >
        <input type="hidden" name="businessId" value={businessId} />

        <SectionCard
          title="Business identity"
          description="How your business appears on invoices and reports."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className={labelClass}>Legal / registered name</span>
              <input
                name="legalName"
                defaultValue={business.legalName ?? ""}
                placeholder={business.name}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className={labelClass}>Phone</span>
              <input
                name="phone"
                defaultValue={business.phone ?? ""}
                placeholder="98XXXXXXXX"
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className={labelClass}>Email</span>
              <input
                name="email"
                type="email"
                defaultValue={business.email ?? ""}
                placeholder="shop@example.com"
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className={labelClass}>Address</span>
              <input
                name="address"
                defaultValue={business.address}
                placeholder="Birtamod, Jhapa"
                className={inputClass}
              />
            </label>
          </div>
        </SectionCard>

        <SectionCard
          title="Tax & registration"
          description="Optional for internal records. Required before issuing tax invoices."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className={labelClass}>PAN / VAT status</span>
              <select
                name="panVatStatus"
                defaultValue={panVatStatus}
                className={inputClass}
              >
                <option value="unregistered">Not registered yet</option>
                <option value="pan">PAN registered</option>
                <option value="vat">VAT registered</option>
              </select>
            </label>
            <label className="block">
              <span className={labelClass}>VAT number</span>
              <input
                name="vatNumber"
                defaultValue={business.vatNumber ?? ""}
                placeholder="Only if VAT registered"
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className={labelClass}>Registration authority</span>
              <input
                name="registrationAuthority"
                defaultValue={business.registrationAuthority ?? ""}
                placeholder="Office of Company Registrar, Ward office…"
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className={labelClass}>Registration number</span>
              <input
                name="registrationNumber"
                defaultValue={business.registrationNumber ?? ""}
                placeholder="Company / firm registration no."
                className={inputClass}
              />
            </label>
          </div>
          <p className={hintClass}>
            Registration documents can be kept on file with your accountant.
            Saathi only stores the reference numbers you enter here.
          </p>
        </SectionCard>

        <SectionCard
          title="What do you do?"
          description="Pick the closest model, then keep only the modules you need."
        >
          <label className="block">
            <span className={labelClass}>Operating model</span>
            <select
              name="operatingModel"
              defaultValue={business.category ?? ""}
              className={inputClass}
            >
              <option value="" disabled>
                Select one
              </option>
              {OPERATING_MODELS.map((model) => (
                <option key={model.key} value={model.key}>
                  {model.label} — {model.hint}
                </option>
              ))}
            </select>
          </label>

          <div className="mt-4">
            <p className={labelClass}>Modules to show in this workspace</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {MODULES.map((module) => (
                <label
                  key={module.key}
                  className="flex items-start gap-2 rounded-xl border border-line bg-white px-3 py-2.5"
                >
                  <input
                    type="checkbox"
                    name="modules"
                    value={module.key}
                    defaultChecked={activeModules.includes(module.key)}
                    className="mt-0.5 h-3.5 w-3.5 rounded border-line accent-brand-600"
                  />
                  <span>
                    <span className="block text-[10.5px] font-bold text-ink-800">
                      {module.label}
                    </span>
                    <span className="block text-[9px] leading-relaxed text-ink-400">
                      {module.hint}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            <p className={hintClass}>
              All modules share the same customers, suppliers, payments and
              accounting engine, so switching one on never duplicates data.
            </p>
          </div>
        </SectionCard>

        <SectionCard
          title="Preferences"
          description="Fiscal year, invoice branding and where you are starting from."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className={labelClass}>Fiscal year starts</span>
              <select
                name="fiscalYearStartMonth"
                defaultValue={String(business.fiscalYearStartMonth ?? 7)}
                className={inputClass}
              >
                {MONTH_NAMES.map((month, index) => (
                  <option key={month} value={index + 1}>
                    {month}
                    {index + 1 === 7 ? " (Shrawan, Nepal default)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={labelClass}>Invoice number prefix</span>
              <input
                name="invoicePrefix"
                maxLength={8}
                defaultValue={business.invoicePrefix ?? ""}
                placeholder="INV"
                className={inputClass}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className={labelClass}>Invoice footer</span>
              <input
                name="invoiceFooter"
                maxLength={160}
                defaultValue={business.invoiceFooter ?? ""}
                placeholder="Thank you! Goods once sold are not returned."
                className={inputClass}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className={labelClass}>Where are you starting from?</span>
              <select
                name="existingBusiness"
                defaultValue={business.onboarding?.existingBusiness ? "on" : ""}
                className={inputClass}
              >
                <option value="">New business — start with an empty workspace</option>
                <option value="on">
                  Existing business — I will enter opening stock &amp; balances
                </option>
              </select>
              <span className={hintClass}>
                Existing businesses go to Opening stock after saving to enter
                what is on the shelf; cash and khata balances can be entered
                from Khata and Finance.
              </span>
            </label>
          </div>

          <p className="mt-3 flex flex-wrap items-center gap-1.5 rounded-xl bg-sand-50 px-3 py-2.5 text-[9.5px] leading-relaxed text-ink-400">
            Need your accountant in here?{" "}
            <Link
              href={`/business/${businessId}/team`}
              className="font-bold text-brand-700"
            >
              Invite them from Team &amp; access
            </Link>{" "}
            and grant only the books they should see.
          </p>
        </SectionCard>
      </ActionForm>
    </div>
  );
}
