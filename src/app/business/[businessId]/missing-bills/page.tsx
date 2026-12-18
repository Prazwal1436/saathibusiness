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
  canManageInventory,
  canOverride,
  hasBusinessPermission,
  requireBusinessAccess,
} from "@/server/auth";
import {
  createMissingBillAction,
  updateMissingBillAction,
} from "@/server/actions/missing-bills";

export default function MissingBillsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MissingBills params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const statusLabels: Record<string, { label: string; tone: BadgeTone }> = {
  open: { label: "Open", tone: "neutral" },
  invoice_requested: { label: "Invoice requested", tone: "sky" },
  supplier_responded: { label: "Supplier responded", tone: "violet" },
  partially_resolved: { label: "Partly resolved", tone: "amber" },
  resolved: { label: "Resolved", tone: "brand" },
  unresolved: { label: "Unresolved", tone: "red" },
  escalated: { label: "Escalated for review", tone: "amber" },
};

async function MissingBills({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);

  const { missingBillCases } = await collections();
  const cases = await missingBillCases
    .find({ businessId })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();

  const canDeclare =
    hasBusinessPermission(membership, "purchases") ||
    canManageInventory(membership);
  const canReview =
    canDeclare || canOverride(membership) ||
    hasBusinessPermission(membership, "accounting");

  const openCases = cases.filter(
    (entry) => entry.status !== "resolved" && entry.status !== "unresolved",
  );
  const awaitingSupplier = cases.filter(
    (entry) =>
      entry.status === "invoice_requested" ||
      entry.status === "supplier_responded",
  );
  const estimatedValue = cases.reduce(
    (sum, entry) => sum + Math.round(entry.qty * entry.estimatedUnitCost),
    0,
  );

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Existing business · Bill recovery
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Missing purchase bills{" "}
          <span className="font-np text-[18px] font-bold text-ink-500">बिल नभएको माल</span>
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Declare goods you hold without a valid invoice, keep the evidence you
          have, and track the request for a genuine copy from the supplier.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[10.5px] leading-relaxed text-red-700">
        <Icon name="shield" size={13} className="mt-0.5 shrink-0" />
        <span>
          Saathi <strong>never creates, alters or backdates a purchase invoice</strong>.
          A case only records what exists. Any regularization or tax adjustment
          depends on official government authorization and an accountant&apos;s review.
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Cases" value={cases.length} hint="All declared goods" icon="file" />
        <StatCard label="Still open" value={openCases.length} hint="Not resolved yet" icon="alert" tone="gold" />
        <StatCard label="Waiting on supplier" value={awaitingSupplier.length} hint="Invoice requested / replied" icon="phone" tone="sky" />
        <StatCard label="Approx. value" value={formatPaisa(estimatedValue)} hint="Qty × approximate cost" icon="wallet" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_0.85fr]">
        <SectionCard
          title="Declared cases"
          description="Newest first. Every step is appended to the case history."
          action={<Badge tone="neutral">{cases.length} total</Badge>}
        >
          {cases.length === 0 ? (
            <EmptyState
              icon="file"
              title="No missing-bill cases"
              body="If you hold goods without an invoice, declare them with the form beside this card so they stay visible rather than guessed."
            />
          ) : (
            <ul className="divide-y divide-line/70">
              {cases.map((entry) => {
                const status = statusLabels[entry.status] ?? {
                  label: entry.status,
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
                          {entry.qty} units · approx {formatPaisa(entry.estimatedUnitCost)}/unit · {formatDateTime(entry.createdAt)}
                        </p>
                      </div>
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </div>

                    <p className="text-[9.5px] leading-relaxed text-ink-400">
                      {entry.supplierName || "No supplier recorded"}
                      {entry.supplierContact ? ` (${entry.supplierContact})` : ""}
                      {entry.purchasePeriodFrom || entry.purchasePeriodTo
                        ? ` · period ${formatDate(entry.purchasePeriodFrom)} – ${formatDate(entry.purchasePeriodTo)}`
                        : ""}
                      {entry.receivedInvoiceNumber
                        ? ` · invoice copy ${entry.receivedInvoiceNumber}`
                        : " · no invoice copy yet"}
                    </p>

                    <p className="text-[9.5px] leading-relaxed text-ink-400">
                      {[
                        entry.khataReference && `Khata: ${entry.khataReference}`,
                        entry.paymentEvidence && `Payment: ${entry.paymentEvidence}`,
                        entry.deliveryReceipt && `Delivery: ${entry.deliveryReceipt}`,
                        entry.otherEvidence && `Other: ${entry.otherEvidence}`,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "No supporting evidence recorded yet."}
                    </p>

                    <p className="rounded-lg bg-sand-50 px-2.5 py-1.5 text-[9px] font-semibold text-ink-500">
                      {entry.caseLog.length} step{entry.caseLog.length === 1 ? "" : "s"} · last:{" "}
                      {entry.caseLog[entry.caseLog.length - 1].action.replace(/_/g, " ")}
                      {entry.caseLog[entry.caseLog.length - 1].note
                        ? ` — ${entry.caseLog[entry.caseLog.length - 1].note}`
                        : ""}
                    </p>

                    {canReview && (
                      <details className="rounded-xl border border-line bg-sand-50/60 px-2.5 py-2">
                        <summary className="cursor-pointer text-[9.5px] font-extrabold text-brand-700">
                          Update this case
                        </summary>
                        <ActionForm
                          action={updateMissingBillAction}
                          submitLabel="Save step"
                          pendingLabel="Saving…"
                          resetOnSuccess
                          className="mt-2 space-y-2"
                          submitClassName="!px-3 !py-1.5 !text-[9.5px]"
                        >
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="caseId" value={entry._id} />
                          <div className="grid gap-2 sm:grid-cols-2">
                            <label className="block">
                              <span className="mb-1 block text-[9px] font-bold text-ink-600">Step</span>
                              <select name="action" defaultValue="request_invoice" className={inputClass}>
                                <option value="request_invoice">Ask supplier for a copy</option>
                                <option value="supplier_response">Log supplier response</option>
                                <option value="escalate">Escalate for accountant / IRD review</option>
                                <option value="resolve">Close this case</option>
                                <option value="reopen">Reopen</option>
                              </select>
                            </label>
                            <label className="block">
                              <span className="mb-1 block text-[9px] font-bold text-ink-600">Close as</span>
                              <select name="resolution" defaultValue="unresolved" className={inputClass}>
                                <option value="resolved">Resolved</option>
                                <option value="partially_resolved">Partly resolved</option>
                                <option value="unresolved">Unresolved</option>
                              </select>
                            </label>
                            <label className="block">
                              <span className="mb-1 block text-[9px] font-bold text-ink-600">Invoice copy no.</span>
                              <input name="receivedInvoiceNumber" maxLength={60} className={inputClass} />
                            </label>
                            <label className="block">
                              <span className="mb-1 block text-[9px] font-bold text-ink-600">Invoice date</span>
                              <input name="receivedInvoiceDate" type="date" className={inputClass} />
                            </label>
                            <label className="block sm:col-span-2">
                              <span className="mb-1 block text-[9px] font-bold text-ink-600">Tax evidence</span>
                              <select name="taxEligibility" defaultValue={entry.taxEligibility} className={inputClass}>
                                <option value="needs_review">Needs review</option>
                                <option value="eligible">Eligible evidence</option>
                                <option value="ineligible">Not allowable</option>
                              </select>
                            </label>
                          </div>
                          <label className="block">
                            <span className="mb-1 block text-[9px] font-bold text-ink-600">Note</span>
                            <input name="note" maxLength={300} placeholder="Called the supplier, they will send a copy…" className={inputClass} />
                          </label>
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
          title="Declare goods without a bill"
          description="Understand: this records a case, it does not post a purchase."
        >
          {canDeclare ? (
            <ActionForm
              action={createMissingBillAction}
              submitLabel="Declare case"
              pendingLabel="Saving…"
              resetOnSuccess
            >
              <input type="hidden" name="businessId" value={businessId} />
              <div className="grid grid-cols-2 gap-2.5">
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Goods</span>
                  <input name="productName" required placeholder="Rice 25kg bags" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Quantity</span>
                  <input name="qty" type="number" min="0.001" step="0.001" required className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Approx. cost / unit</span>
                  <input name="estimatedCost" type="number" min="0" step="0.01" required placeholder="0.00" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Bought from</span>
                  <input name="periodFrom" type="date" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Bought until</span>
                  <input name="periodTo" type="date" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Supplier</span>
                  <input name="supplierName" maxLength={120} className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Supplier contact</span>
                  <input name="supplierContact" maxLength={120} placeholder="Phone / address" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Khata / ledger reference</span>
                  <input name="khataReference" maxLength={200} placeholder="Old diary page, credit entry…" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Payment evidence</span>
                  <input name="paymentEvidence" maxLength={300} placeholder="Bank slip, cheque, cash memo…" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Delivery receipt</span>
                  <input name="deliveryReceipt" maxLength={300} placeholder="Transport slip, gate pass…" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Other evidence</span>
                  <input name="otherEvidence" maxLength={500} placeholder="Photos, messages, witness…" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                  <input name="notes" maxLength={500} className={inputClass} />
                </label>
              </div>
            </ActionForm>
          ) : (
            <p className="rounded-xl bg-sand-50 px-3 py-2.5 text-[10.5px] leading-relaxed text-ink-400">
              Your role cannot declare cases. Ask the owner for Purchases or
              Inventory access.
            </p>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
