import { Suspense } from "react";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import {
  Badge,
  EmptyState,
  SectionCard,
  StatCard,
  type BadgeTone,
} from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate, formatDateTime } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import {
  canManageFinance,
  canManageInventory,
  requireBusinessAccess,
} from "@/server/auth";
import {
  recordOpeningStockAction,
  reviewOpeningStockAction,
} from "@/server/actions/opening-stock";

export default function OpeningStockPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OpeningStock params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const documentationLabels: Record<string, { label: string; tone: BadgeTone }> = {
  fully_documented: { label: "Fully documented", tone: "brand" },
  partially_documented: { label: "Partly documented", tone: "amber" },
  undocumented: { label: "Undocumented legacy", tone: "red" },
  underbilled: { label: "Historically underbilled", tone: "violet" },
};

const verificationLabels: Record<string, { label: string; tone: BadgeTone }> = {
  unverified: { label: "Unverified", tone: "neutral" },
  supplier_confirmed: { label: "Supplier confirmed", tone: "sky" },
  accountant_reviewed: { label: "Accountant reviewed", tone: "sky" },
  approved: { label: "Approved", tone: "brand" },
  rejected: { label: "Rejected", tone: "red" },
};

const taxLabels: Record<string, { label: string; tone: BadgeTone }> = {
  eligible: { label: "Tax evidence OK", tone: "brand" },
  ineligible: { label: "Not tax-allowable", tone: "red" },
  needs_review: { label: "Tax: needs review", tone: "amber" },
};

async function OpeningStock({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);

  const { products, openingStock } = await collections();
  const [productDocs, entries] = await Promise.all([
    products
      .find({ businessId, status: "active" })
      .sort({ name: 1 })
      .limit(500)
      .toArray(),
    openingStock.find({ businessId }).sort({ createdAt: -1 }).limit(100).toArray(),
  ]);

  const canRecord = canManageInventory(membership);
  const canReview = canManageInventory(membership) || canManageFinance(membership);

  const declaredTotal = entries.reduce((sum, entry) => sum + entry.declaredValue, 0);
  const documentedTotal = entries.reduce((sum, entry) => sum + entry.documentedValue, 0);
  const unresolvedGap = entries
    .filter((entry) => entry.verificationStatus !== "approved")
    .reduce((sum, entry) => sum + entry.discrepancy, 0);
  const pendingReview = entries.filter(
    (entry) =>
      entry.verificationStatus === "unverified" ||
      entry.verificationStatus === "supplier_confirmed" ||
      entry.verificationStatus === "accountant_reviewed",
  ).length;

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Existing business · Opening inventory
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Opening stock <span className="font-np text-[18px] font-bold text-ink-500">सुरु मौज्दात</span>
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Count what you physically have, record the invoice cost and the cost you
          actually paid, and classify how well each item is documented. Stock is
          posted once and never edited silently.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Opening items" value={entries.length} hint="Recorded entries" icon="box" />
        <StatCard label="Declared value" value={formatPaisa(declaredTotal)} hint="What you actually paid" icon="wallet" tone="gold" />
        <StatCard label="Invoice value" value={formatPaisa(documentedTotal)} hint="Cost shown on paper" icon="file" tone="sky" />
        <StatCard label="Open gap / review" value={formatPaisa(unresolvedGap)} hint={`${pendingReview} awaiting review`} icon="alert" tone="violet" />
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[10.5px] leading-relaxed text-amber-800">
        <Icon name="shield" size={13} className="mt-0.5 shrink-0" />
        <span>
          Inventory is valued at what you declared you paid. The invoice cost and
          tax-allowable value stay separate, and <strong>no VAT credit is posted
          automatically</strong> from opening stock. A tax decision is a recorded
          review, not a bookkeeping shortcut.
        </span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_0.85fr]">
        <SectionCard
          title="Opening stock entries"
          description="Newest first. Each entry keeps its original values and review history."
          action={<Badge tone="neutral">{entries.length} recorded</Badge>}
        >
          {entries.length === 0 ? (
            <EmptyState
              icon="database"
              title="No opening stock yet"
              body="Record your first item with the form beside this card. Count the shelf, then match it to bills where you have them."
            />
          ) : (
            <ul className="divide-y divide-line/70">
              {entries.map((entry) => {
                const documentation =
                  documentationLabels[entry.documentationStatus] ??
                  { label: entry.documentationStatus, tone: "neutral" as BadgeTone };
                const verification =
                  verificationLabels[entry.verificationStatus] ??
                  { label: entry.verificationStatus, tone: "neutral" as BadgeTone };
                const tax = taxLabels[entry.taxEligibility] ?? {
                  label: entry.taxEligibility,
                  tone: "neutral" as BadgeTone,
                };

                return (
                  <li key={entry._id} className="space-y-2.5 py-3.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-bold text-ink-900">
                          {entry.productName}
                          <span className="font-mono text-[9px] font-bold text-ink-400">
                            {entry.reference}
                          </span>
                        </p>
                        <p className="text-[9.5px] font-semibold text-ink-400">
                          {entry.qty} {entry.unit} · {entry.sku} · {formatDateTime(entry.createdAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11.5px] font-extrabold text-ink-900 tabular">
                          {formatPaisa(entry.declaredValue)}
                        </p>
                        <p className="text-[9px] font-semibold text-ink-400 tabular">
                          invoice {formatPaisa(entry.documentedValue)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={documentation.tone}>{documentation.label}</Badge>
                      <Badge tone={verification.tone}>{verification.label}</Badge>
                      <Badge tone={tax.tone}>{tax.label}</Badge>
                      {entry.discrepancy !== 0 && (
                        <Badge tone={entry.discrepancy > 0 ? "amber" : "neutral"}>
                          Gap {formatPaisa(entry.discrepancy)}
                        </Badge>
                      )}
                    </div>

                    <p className="text-[9.5px] leading-relaxed text-ink-400">
                      {entry.supplierName || "No supplier recorded"}
                      {entry.invoiceNumber ? ` · invoice ${entry.invoiceNumber}` : " · no invoice"}
                      {entry.invoiceDate ? ` · ${formatDate(entry.invoiceDate)}` : ""}
                      {entry.evidence ? ` · evidence: ${entry.evidence}` : ""}
                    </p>

                    {entry.reviewLog.length > 0 && (
                      <p className="rounded-lg bg-sand-50 px-2.5 py-1.5 text-[9px] font-semibold text-ink-500">
                        {entry.reviewLog.length} review
                        {entry.reviewLog.length === 1 ? "" : "s"} · last:{" "}
                        {entry.reviewLog[entry.reviewLog.length - 1].action.replace(/_/g, " ")}
                        {entry.reviewLog[entry.reviewLog.length - 1].note
                          ? ` — ${entry.reviewLog[entry.reviewLog.length - 1].note}`
                          : ""}
                      </p>
                    )}

                    {canReview && (
                      <details className="rounded-xl border border-line bg-sand-50/60 px-2.5 py-2">
                        <summary className="cursor-pointer text-[9.5px] font-extrabold text-brand-700">
                          Review this entry
                        </summary>
                        <ActionForm
                          action={reviewOpeningStockAction}
                          submitLabel="Save review"
                          pendingLabel="Saving…"
                          resetOnSuccess
                          className="mt-2 space-y-2"
                          submitClassName="!px-3 !py-1.5 !text-[9.5px]"
                        >
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="openingId" value={entry._id} />
                          <div className="grid gap-2 sm:grid-cols-2">
                            <label className="block">
                              <span className="mb-1 block text-[9px] font-bold text-ink-600">Action</span>
                              <select name="action" defaultValue="supplier_confirm" className={inputClass}>
                                <option value="supplier_confirm">Supplier confirmed</option>
                                <option value="accountant_review">Accountant reviewed</option>
                                <option value="approve">Approve record</option>
                                <option value="reject">Reject / dispute</option>
                                <option value="tax_review">Tax evidence decision</option>
                                <option value="correction">Correct invoice details</option>
                              </select>
                            </label>
                            <label className="block">
                              <span className="mb-1 block text-[9px] font-bold text-ink-600">Tax decision</span>
                              <select name="taxEligibility" defaultValue={entry.taxEligibility} className={inputClass}>
                                <option value="needs_review">Needs review</option>
                                <option value="eligible">Eligible evidence</option>
                                <option value="ineligible">Not allowable</option>
                              </select>
                            </label>
                          </div>
                          <label className="block">
                            <span className="mb-1 block text-[9px] font-bold text-ink-600">Note</span>
                            <input
                              name="note"
                              maxLength={300}
                              placeholder="Supplier confirmed by phone on…"
                              className={inputClass}
                            />
                          </label>
                          <div className="rounded-lg border border-dashed border-line bg-white/60 p-2">
                            <p className="mb-1.5 text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-ink-400">
                              Correction fields · only for “Correct invoice details”
                            </p>
                            <div className="grid gap-2 sm:grid-cols-2">
                              <label className="block">
                                <span className="mb-1 block text-[9px] font-bold text-ink-600">Supplier name</span>
                                <input name="correctedSupplierName" maxLength={120} defaultValue={entry.supplierName} className={inputClass} />
                              </label>
                              <label className="block">
                                <span className="mb-1 block text-[9px] font-bold text-ink-600">Invoice number</span>
                                <input name="correctedInvoiceNumber" maxLength={60} defaultValue={entry.invoiceNumber} className={inputClass} />
                              </label>
                              <label className="block sm:col-span-2">
                                <span className="mb-1 block text-[9px] font-bold text-ink-600">Evidence notes</span>
                                <input name="correctedEvidence" maxLength={500} defaultValue={entry.evidence} className={inputClass} />
                              </label>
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

        <SectionCard
          title="Record an item"
          description="One shelf item at a time. Add the product in Inventory first."
        >
          {productDocs.length === 0 ? (
            <p className="rounded-xl bg-sand-50 px-3 py-2.5 text-[10.5px] leading-relaxed text-ink-400">
              Add products in Inventory first, then come back to record opening
              quantities and documentation.
            </p>
          ) : canRecord ? (
            <ActionForm
              action={recordOpeningStockAction}
              submitLabel="Post opening stock"
              pendingLabel="Posting…"
              resetOnSuccess
            >
              <input type="hidden" name="businessId" value={businessId} />
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Product</span>
                <select name="productId" required className={inputClass}>
                  <option value="">Select product…</option>
                  {productDocs.map((product) => (
                    <option key={product._id} value={product._id}>
                      {product.name} · {product.sku} · on hand {product.stockQty} {product.unit}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Quantity</span>
                  <input name="qty" type="number" min="0.001" step="0.001" required placeholder="10" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Sale price</span>
                  <input name="salePrice" type="number" min="0" step="0.01" placeholder="0.00" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Invoice cost / unit</span>
                  <input name="documentedCost" type="number" min="0" step="0.01" required placeholder="80.00" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Actually paid / unit</span>
                  <input name="declaredCost" type="number" min="0" step="0.01" required placeholder="100.00" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Tax rate %</span>
                  <input name="taxRate" type="number" min="0" max="100" step="0.01" defaultValue="13" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Documentation</span>
                  <select name="documentationStatus" defaultValue="partially_documented" className={inputClass}>
                    <option value="fully_documented">Fully documented</option>
                    <option value="partially_documented">Partly documented</option>
                    <option value="undocumented">Undocumented legacy</option>
                    <option value="underbilled">Historically underbilled</option>
                  </select>
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Supplier name</span>
                  <input name="supplierName" maxLength={120} placeholder="Who did you buy from?" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Invoice number</span>
                  <input name="invoiceNumber" maxLength={60} placeholder="If you have one" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Invoice date</span>
                  <input name="invoiceDate" type="date" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Supporting evidence</span>
                  <input name="evidence" maxLength={500} placeholder="Bill photo, WhatsApp confirmation, bank slip…" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                  <input name="notes" maxLength={500} placeholder="Anything the reviewer should know" className={inputClass} />
                </label>
              </div>
            </ActionForm>
          ) : (
            <p className="rounded-xl bg-sand-50 px-3 py-2.5 text-[10.5px] leading-relaxed text-ink-400">
              Your role cannot record stock. Ask the owner for Inventory access.
            </p>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
