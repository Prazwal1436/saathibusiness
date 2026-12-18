import { Suspense } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import {
  Badge,
  EmptyState,
  SectionCard,
  StatCard,
} from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate, titleCase } from "@/lib/format";
import { canOverride, requireBusinessAccess } from "@/server/auth";
import { createTaxRuleAction } from "@/server/actions/tax";

export default function TaxPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Tax params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Tax({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { business, membership } = await requireBusinessAccess(businessId);
  const canManage = canOverride(membership);

  const { taxRules } = await collections();
  const rules = await taxRules
    .find({ businessId })
    .sort({ kind: 1, effectiveFrom: -1 })
    .limit(200)
    .toArray();

  const now = new Date();
  const activeFor = (kind: string) =>
    rules
      .filter(
        (rule) =>
          rule.kind === kind &&
          rule.effectiveFrom <= now &&
          (!rule.effectiveTo || rule.effectiveTo > now),
      )
      .sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime())[0];
  const activeVat = activeFor("vat");
  const activeTds = activeFor("tds");
  const verified = rules.filter((rule) => rule.verified).length;

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Compliance
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          IRD tax rules
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Rates are versioned with an effective date and a source. Transactions keep the rate that
          applied on their date; nothing is silently re-rated.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[10.5px] leading-relaxed text-amber-800">
        <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
        <span>
          A rule marked “unverified” is a placeholder. Tax calculations and statutory report
          layouts must be reviewed by a qualified accountant against current IRD requirements
          before production filing.
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Tax status" value={titleCase(business.panVatStatus ?? "not set")} hint={business.vatNumber ? `VAT ${business.vatNumber}` : "No VAT number"} icon="shield" />
        <StatCard label="Rules stored" value={rules.length} hint="All versions" icon="file" tone="sky" />
        <StatCard label="Verified" value={verified} hint="Accountant-checked" icon="check" tone="gold" />
        <StatCard label="Active VAT" value={activeVat ? `${activeVat.rate}%` : "—"} hint={activeVat ? `From ${formatDate(activeVat.effectiveFrom)}` : "No active rule"} icon="calculator" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <SectionCard title="Rule versions" description="Newest version first within each kind.">
          {rules.length === 0 ? (
            <EmptyState
              icon="file"
              title="No tax rules yet"
              body="Add the verified rates your accountant has checked against IRD guidance."
            />
          ) : (
            <ul className="divide-y divide-line/70">
              {rules.map((rule) => (
                <li key={rule._id} className="flex flex-wrap items-center gap-2 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-ink-900">
                      {rule.code} · {rule.name}
                      <Badge tone={rule.kind === "vat" ? "sky" : rule.kind === "tds" ? "violet" : "neutral"}>
                        {rule.kind.toUpperCase()}
                      </Badge>
                      {rule.verified ? <Badge tone="brand">Verified</Badge> : <Badge tone="amber">Unverified</Badge>}
                    </p>
                    <p className="truncate text-[9px] font-semibold text-ink-400">
                      {rule.rate}% from {formatDate(rule.effectiveFrom)}
                      {rule.effectiveTo ? ` to ${formatDate(rule.effectiveTo)}` : ""}
                      {rule.source ? ` · ${rule.source}` : ""}
                      {rule.notes ? ` · ${rule.notes}` : ""}
                    </p>
                  </div>
                  <span className="text-[12px] font-extrabold text-ink-800">{rule.rate}%</span>
                </li>
              ))}
            </ul>
          )}

          <p className="mt-3 rounded-xl bg-sand-50 px-3 py-2.5 text-[9.5px] leading-relaxed text-ink-500">
            Active TDS default: {activeTds ? `${activeTds.rate}% (${activeTds.code})` : "not set"}.
            TDS is withheld from a supplier bill from the purchase register.
          </p>
        </SectionCard>

        <SectionCard title="Add a rule version" description="Use the official source and effective date.">
          {canManage ? (
            <ActionForm action={createTaxRuleAction} submitLabel="Save rule" pendingLabel="Saving…">
              <input type="hidden" name="businessId" value={businessId} />
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Code</span>
                  <input name="code" required maxLength={40} placeholder="VAT-13" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Kind</span>
                  <select name="kind" defaultValue="vat" className={inputClass}>
                    <option value="vat">VAT</option>
                    <option value="tds">TDS</option>
                    <option value="threshold">Threshold</option>
                  </select>
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Name</span>
                  <input name="name" maxLength={80} placeholder="Standard VAT rate" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Rate %</span>
                  <input name="rate" type="number" min="0" max="100" step="0.001" required className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Effective from</span>
                  <input name="effectiveFrom" type="date" required className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Official source</span>
                  <input name="source" maxLength={300} placeholder="IRD notice / Finance Act section" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                  <input name="notes" maxLength={500} className={inputClass} />
                </label>
              </div>
              <label className="flex items-start gap-2 text-[9.5px] font-semibold leading-relaxed text-ink-500">
                <input type="checkbox" name="verified" className="mt-0.5 h-3.5 w-3.5 accent-brand-600" />
                An accountant verified this rate against the official source.
              </label>
            </ActionForm>
          ) : (
            <p className="text-[10.5px] text-ink-400">
              Only confidential financial access can add tax rules.
            </p>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
