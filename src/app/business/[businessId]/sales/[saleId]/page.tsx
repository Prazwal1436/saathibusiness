import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, SectionCard, type BadgeTone } from "@/components/admin/Ui";
import { PrintButton } from "@/components/business/PrintButton";
import { ShareButton } from "@/components/business/ShareButton";
import { collections } from "@/lib/collections";
import { formatDate, formatDateTime } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { canOverride, requireBusinessAccess } from "@/server/auth";
import {
  createPaymentIntentAction,
  markPaymentIntentPaidAction,
  refundPaymentIntentAction,
} from "@/server/actions/payment-intents";
import { voidSaleAction } from "@/server/actions/sales";
import { isFonepayConfigured } from "@/server/fonepay";
import { listPaymentIntents } from "@/server/payment-intents";

const inputClass =
  "h-8 w-full rounded-lg border border-line bg-white px-2 text-[10.5px] font-semibold text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:outline-none";

export default function SaleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; saleId: string }>;
  searchParams: Promise<{ posted?: string; format?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SaleDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function SaleDetail({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; saleId: string }>;
  searchParams: Promise<{ posted?: string; format?: string }>;
}) {
  const { businessId, saleId } = await params;
  const { posted, format } = await searchParams;
  const { business, membership } = await requireBusinessAccess(businessId);

  const { sales } = await collections();
  const sale = await sales.findOne({ _id: saleId, businessId });
  if (!sale) notFound();

  const due = sale.total - sale.paidAmount;
  const canVoid = canOverride(membership);
  const paper = ["a4", "a5", "58", "80"].includes(format ?? "")
    ? (format as string)
    : "a4";
  const maxWidth =
    paper === "58" ? "58mm" : paper === "80" ? "80mm" : paper === "a5" ? "148mm" : "210mm";
  const compact = paper === "58" || paper === "80";
  const invoiceLabel =
    sale.invoiceType === "pan_bill" ? "PAN bill" : "VAT tax invoice";

  const intents = await listPaymentIntents(businessId, sale._id);
  const activeIntent =
    intents.find((intent) => intent.status === "pending") ??
    intents.find((intent) => intent.status === "paid" && !intent.settledAt);
  const qrDataUrl = activeIntent
    ? await QRCode.toDataURL(activeIntent.qrPayload, { margin: 1, width: 200 })
    : null;
  const fonepayLive = isFonepayConfigured();
  const intentTone: Record<string, BadgeTone> = {
    pending: "sky",
    paid: "brand",
    expired: "neutral",
    failed: "red",
    refunded: "violet",
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Invoice
          </p>
          <h1 className="mt-2 text-[24px] font-extrabold tracking-[-0.035em] text-ink-950">
            {sale.invoiceNumber}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-xl border border-line bg-white p-1">
            {["a4", "a5", "58", "80"].map((size) => (
              <Link
                key={size}
                href={`/business/${businessId}/sales/${saleId}?format=${size}`}
                className={`rounded-lg px-2 py-1 text-[9px] font-extrabold ${
                  paper === size
                    ? "bg-ink-950 text-white"
                    : "text-ink-400 hover:text-ink-900"
                }`}
              >
                {size === "58" || size === "80" ? `${size}mm` : size.toUpperCase()}
              </Link>
            ))}
          </div>
          <ShareButton />
          <PrintButton label="Print / save PDF" />
          <Link
            href={`/business/${businessId}/sales`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-[11px] font-bold text-ink-500 hover:text-ink-900"
          >
            <Icon name="arrow-right" size={12} className="rotate-180" />
            Register
          </Link>
        </div>
      </div>

      {posted && (
        <div className="flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-[11.5px] font-semibold text-brand-800 print:hidden">
          <Icon name="check-circle" size={14} />
          Sale posted. Stock, revenue, VAT and Khata were updated together.
        </div>
      )}

      <article
        style={{ maxWidth }}
        className={`mx-auto w-full rounded-2xl border border-line bg-white shadow-card print:border-0 print:shadow-none ${compact ? "p-3" : "p-5 sm:p-7"}`}
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-[16px] font-extrabold tracking-[-0.03em] text-ink-950">{business.name}</p>
            <p className="mt-1 text-[10.5px] font-semibold text-ink-400">
              {business.address || "Nepal"}
              {business.pan ? ` · PAN/VAT ${business.pan}` : ""}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[9px] font-extrabold uppercase tracking-[0.16em] text-brand-600">
              {invoiceLabel}
            </p>
            <p className="mt-1 font-mono text-[12px] font-bold text-ink-900">{sale.invoiceNumber}</p>
            <p className="text-[10px] font-semibold text-ink-400">{formatDate(sale.date)}</p>
            {sale.status === "void" && <Badge tone="red">Voided</Badge>}
          </div>
        </header>

        <div className="grid gap-4 border-b border-line py-4 sm:grid-cols-2">
          <div>
            <p className="text-[8.5px] font-extrabold uppercase tracking-[0.12em] text-ink-400">Billed to</p>
            <p className="mt-1 text-[12px] font-bold text-ink-900">{sale.customerName}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-[8.5px] font-extrabold uppercase tracking-[0.12em] text-ink-400">Payment</p>
            <p className="mt-1 text-[12px] font-bold capitalize text-ink-900">
              {sale.paymentSplits && sale.paymentSplits.length > 0
                ? sale.paymentSplits
                    .map((split) => `${split.method} ${formatPaisa(split.amount)}`)
                    .join(" · ")
                : sale.paymentMethod}
            </p>
          </div>
        </div>

        <table className="mt-4 w-full text-left text-[11px]">
          <thead>
            <tr className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
              <th className="pb-2">Item</th>
              <th className="pb-2 text-right">Qty</th>
              <th className="pb-2 text-right">Rate</th>
              <th className="pb-2 text-right">Disc.</th>
              <th className="pb-2 text-right">Tax</th>
              <th className="pb-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {sale.lines.map((line, index) => (
              <tr key={`${line.productId}-${index}`}>
                <td className="py-2.5 pr-2 font-bold text-ink-900">{line.name}</td>
                <td className="py-2.5 text-right font-semibold text-ink-600">{line.qty}</td>
                <td className="py-2.5 text-right font-semibold text-ink-600">{formatPaisa(line.unitPrice)}</td>
                <td className="py-2.5 text-right font-semibold text-ink-500">{line.discount ? formatPaisa(line.discount) : "—"}</td>
                <td className="py-2.5 text-right font-semibold text-ink-500">
                  {line.taxRate}% · {formatPaisa(line.taxAmount)}
                </td>
                <td className="py-2.5 text-right font-extrabold text-ink-900">{formatPaisa(line.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-5 flex justify-end border-t border-line pt-4">
          <dl className="w-full max-w-[260px] space-y-2 text-[11px]">
            {[
              ["Subtotal", formatPaisa(sale.subtotal)],
              ["VAT", formatPaisa(sale.taxAmount)],
              ["Total", formatPaisa(sale.total)],
              ["Paid", formatPaisa(sale.paidAmount)],
              ["Balance due", formatPaisa(due)],
            ].map(([label, value]) => (
              <div
                key={label}
                className={`flex items-center justify-between gap-3 ${label === "Total" ? "border-t border-line pt-2 text-[13px]" : ""}`}
              >
                <dt className={`font-semibold ${label === "Total" ? "text-ink-900" : "text-ink-400"}`}>{label}</dt>
                <dd className={`font-extrabold ${label === "Balance due" && due > 0 ? "text-amber-700" : "text-ink-900"}`}>{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {sale.notes && <p className="mt-4 rounded-xl bg-sand-50 px-3 py-2.5 text-[10px] text-ink-500">{sale.notes}</p>}

        <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[9px] font-semibold text-ink-400">
          <span>Thank you for your business.</span>
          <span>Posted {formatDateTime(sale.createdAt)}</span>
        </footer>
      </article>

      <SectionCard
        title="Payment QR"
        description={
          fonepayLive
            ? "Dynamic Fonepay QR for the exact amount with a unique reference."
            : "Fonepay is not connected yet. The reference QR is recorded and settlement is verified manually."
        }
      >
        <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
          <div className="flex items-center justify-center rounded-xl border border-line bg-white p-2">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt={`Payment QR ${activeIntent?.reference ?? ""}`}
                width={180}
                height={180}
              />
            ) : (
              <div className="flex h-[180px] w-[180px] items-center justify-center px-4 text-center text-[9px] leading-relaxed text-ink-400">
                Create a payment request to show its QR.
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="rounded-xl bg-sand-50 px-3 py-2.5 text-[9.5px] leading-relaxed text-ink-500">
              {activeIntent ? (
                <>
                  <span className="font-mono font-bold text-ink-800">
                    {activeIntent.reference}
                  </span>{" "}
                  · {formatPaisa(activeIntent.amount)} · expires{" "}
                  {formatDateTime(activeIntent.expiresAt)}
                  <br />
                  {activeIntent.provider === "fonepay"
                    ? "Fonepay QR payload. Callbacks are signature-checked before any settlement."
                    : "Offline reference: no Fonepay credentials are configured, so no provider callback is trusted."}
                </>
              ) : (
                <>
                  Each QR carries the exact amount and a unique reference.
                  Saathi coordinates the payment but never holds merchant
                  funds; settlement goes to your own Fonepay account.
                </>
              )}
            </div>

            {due > 0 && (
              <ActionForm
                action={createPaymentIntentAction}
                submitLabel="Create payment QR"
                pendingLabel="Creating…"
              >
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="saleId" value={sale._id} />
                <input type="hidden" name="partyId" value={sale.customerId ?? ""} />
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">
                    Amount (NPR)
                  </span>
                  <input
                    name="amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    defaultValue={(due / 100).toFixed(2)}
                    className={inputClass}
                  />
                </label>
              </ActionForm>
            )}
          </div>
        </div>

        {intents.length > 0 && (
          <ul className="mt-4 divide-y divide-line/70 border-t border-line pt-3">
            {intents.map((intent) => (
              <li key={intent._id} className="space-y-2 py-2.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-[10px] font-bold text-ink-800">
                      {intent.reference}
                    </p>
                    <p className="text-[8.5px] font-semibold text-ink-400">
                      {formatPaisa(intent.amount)} · {intent.callbacks.length} callback
                      {intent.callbacks.length === 1 ? "" : "s"}
                      {intent.settledAt ? ` · settled ${formatDate(intent.settledAt)}` : ""}
                      {intent.refundedAmount > 0
                        ? ` · refunded ${formatPaisa(intent.refundedAmount)}`
                        : ""}
                    </p>
                  </div>
                  <Badge tone={intentTone[intent.status] ?? "neutral"}>
                    {intent.status}
                  </Badge>
                </div>

                {canVoid &&
                  (intent.status === "pending" || intent.status === "expired") && (
                    <details className="rounded-xl border border-line bg-sand-50/60 px-2.5 py-2">
                      <summary className="cursor-pointer text-[9px] font-extrabold text-brand-700">
                        Verify payment manually
                      </summary>
                      <ActionForm
                        action={markPaymentIntentPaidAction}
                        submitLabel="Mark paid & apply"
                        className="mt-2 space-y-2"
                        submitClassName="!px-3 !py-1.5 !text-[9px]"
                      >
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="saleId" value={sale._id} />
                        <input type="hidden" name="intentId" value={intent._id} />
                        <div className="grid gap-2 sm:grid-cols-2">
                          <input name="transactionId" maxLength={80} placeholder="Bank / Fonepay transaction id" className={inputClass} />
                          <input name="note" maxLength={300} placeholder="Where you verified it" className={inputClass} />
                        </div>
                      </ActionForm>
                    </details>
                  )}

                {canVoid && intent.status === "paid" && intent.settledAt && (
                  <details className="rounded-xl border border-line bg-sand-50/60 px-2.5 py-2">
                    <summary className="cursor-pointer text-[9px] font-extrabold text-brand-700">
                      Refund this payment
                    </summary>
                    <ActionForm
                      action={refundPaymentIntentAction}
                      submitLabel="Post refund"
                      className="mt-2 space-y-2"
                      submitClassName="!px-3 !py-1.5 !text-[9px]"
                    >
                      <input type="hidden" name="businessId" value={businessId} />
                      <input type="hidden" name="saleId" value={sale._id} />
                      <input type="hidden" name="intentId" value={intent._id} />
                      <input name="reason" maxLength={300} placeholder="Reason for the refund" className={inputClass} />
                    </ActionForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      {sale.status === "void" && (
        <SectionCard
          title={`Credit note ${sale.creditNoteNumber ?? ""}`}
          description="This reverses the invoice above. The original invoice is kept unchanged on file."
        >
          <dl className="space-y-2 text-[11px]">
            {[
              ["Amount", formatPaisa(sale.total)],
              ["Reason", sale.voidReason || "Not recorded"],
              ["Voided", sale.voidedAt ? formatDateTime(sale.voidedAt) : "—"],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 border-b border-line/60 pb-2 last:border-0 last:pb-0">
                <dt className="font-semibold text-ink-400">{label}</dt>
                <dd className="text-right font-bold text-ink-800">{value}</dd>
              </div>
            ))}
          </dl>
        </SectionCard>
      )}

      {canVoid && sale.status === "posted" && (
        <SectionCard
          title="Void this invoice"
          description="The invoice is kept, a credit note number is attached and a reversing journal is posted. Stock is restored at its recorded cost."
        >
          <form action={voidSaleAction} className="space-y-3">
            <input type="hidden" name="businessId" value={businessId} />
            <input type="hidden" name="saleId" value={sale._id} />
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">
                Reason (stored with the credit note)
              </span>
              <input
                name="reason"
                required
                maxLength={300}
                placeholder="Wrong item, customer returned goods…"
                className="h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none"
              />
            </label>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink-950 px-5 py-2.5 text-[12.5px] font-extrabold text-white shadow-soft transition-all hover:bg-ink-800"
            >
              Void invoice &amp; issue credit note
            </button>
          </form>
        </SectionCard>
      )}
    </div>
  );
}
