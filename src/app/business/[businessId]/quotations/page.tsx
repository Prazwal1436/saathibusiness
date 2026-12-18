import { Suspense } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import {
  Badge,
  EmptyState,
  SectionCard,
  StatCard,
  type BadgeTone,
} from "@/components/admin/Ui";
import { LineEditor, type ProductOption } from "@/components/business/LineEditor";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";
import {
  convertQuotationAction,
  createQuotationAction,
  quotationDecisionAction,
} from "@/server/actions/quotations";

export default function QuotationsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Quotations params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const statusTone: Record<string, BadgeTone> = {
  draft: "neutral",
  sent: "amber",
  approved: "sky",
  rejected: "red",
  converted: "brand",
};

async function Quotations({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  await requireBusinessAccess(businessId);

  const { orders, parties, products } = await collections();
  const [quotations, customers, productDocs] = await Promise.all([
    orders
      .find({
        businessId,
        $or: [
          { quotationNumber: { $exists: true } },
          { status: { $in: ["draft", "quoted"] } },
        ],
      })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray(),
    parties.find({ businessId, roles: "customer" }).sort({ name: 1 }).limit(300).toArray(),
    products.find({ businessId, status: "active" }).sort({ name: 1 }).limit(500).toArray(),
  ]);

  const options: ProductOption[] = productDocs.map((product) => ({
    id: product._id,
    name: product.name,
    sku: product.sku,
    barcode: product.barcode ?? "",
    salePrice: product.salePrice,
    purchasePrice: product.purchasePrice,
    taxRate: product.taxRate,
    stockQty: product.stockQty,
    unit: product.unit,
  }));

  const open = quotations.filter(
    (quotation) => (quotation.quotationStatus ?? "sent") === "sent",
  );
  const approved = quotations.filter((quotation) => quotation.quotationStatus === "approved");
  const converted = quotations.filter((quotation) => quotation.quotationStatus === "converted");
  const openValue = open.reduce((sum, quotation) => sum + quotation.total, 0);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Quotations
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Quotations &amp; estimates
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Prices, specifications and validity for products, custom jobs, repairs,
          projects and recurring services. A quotation never moves stock or posts
          revenue.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Awaiting answer" value={open.length} hint={formatPaisa(openValue)} icon="file" />
        <StatCard label="Approved" value={approved.length} hint="Ready to convert" icon="check" tone="sky" />
        <StatCard label="Converted" value={converted.length} hint="Order, project or contract" icon="layers" tone="gold" />
        <StatCard label="All quotations" value={quotations.length} hint="Last 100" icon="receipt" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <SectionCard title="Quotations" description="Approve, then convert without retyping.">
          {quotations.length === 0 ? (
            <EmptyState icon="file" title="No quotations" body="Prepare one with the form beside this card." />
          ) : (
            <ul className="divide-y divide-line/70">
              {quotations.map((quotation) => {
                const status = quotation.quotationStatus ?? (quotation.status === "quoted" ? "sent" : "draft");
                return (
                  <li key={quotation._id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-ink-900">
                          {quotation.quotationNumber ?? quotation.orderNumber}
                          <Badge tone={statusTone[status] ?? "neutral"}>{status}</Badge>
                        </p>
                        <p className="text-[9px] font-semibold text-ink-400">
                          {quotation.customerName} · {formatDate(quotation.createdAt)}
                          {quotation.validUntil ? ` · valid to ${formatDate(quotation.validUntil)}` : ""}
                          {quotation.expectedDeliveryAt ? ` · delivery ${formatDate(quotation.expectedDeliveryAt)}` : ""}
                        </p>
                      </div>
                      <span className="text-[11px] font-extrabold text-ink-800">{formatPaisa(quotation.total)}</span>
                    </div>

                    {quotation.specifications && (
                      <p className="rounded-lg bg-sand-50 px-2.5 py-1.5 text-[9px] leading-relaxed text-ink-500">
                        {quotation.specifications}
                      </p>
                    )}
                    {quotation.paymentTerms && (
                      <p className="text-[8.5px] font-semibold text-ink-400">Terms: {quotation.paymentTerms}</p>
                    )}

                    {status !== "converted" && (
                      <div className="flex flex-wrap items-start gap-2">
                        <ActionForm action={quotationDecisionAction} submitLabel="Save answer" className="flex items-center gap-1.5" submitClassName="!px-2 !py-1 !text-[8.5px]">
                          <input type="hidden" name="businessId" value={businessId} />
                          <input type="hidden" name="quotationId" value={quotation._id} />
                          <select name="decision" defaultValue="approve" className="h-7 rounded-lg border border-line bg-white px-1.5 text-[8.5px] font-bold text-ink-600">
                            <option value="approve">Customer approved</option>
                            <option value="reject">Customer rejected</option>
                          </select>
                          <input name="note" maxLength={300} placeholder="Note" className="h-7 w-32 rounded-lg border border-line bg-white px-1.5 text-[8.5px] font-semibold" />
                        </ActionForm>

                        {status === "approved" && (
                          <ActionForm action={convertQuotationAction} submitLabel="Convert" className="flex items-center gap-1.5" submitClassName="!px-2 !py-1 !text-[8.5px]">
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="quotationId" value={quotation._id} />
                            <select name="target" defaultValue="order" className="h-7 rounded-lg border border-line bg-white px-1.5 text-[8.5px] font-bold text-ink-600">
                              <option value="order">Confirmed order</option>
                              <option value="project">Project</option>
                              <option value="service_contract">Service contract</option>
                            </select>
                          </ActionForm>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="New quotation" description="No stock, revenue or tax invoice is created.">
          <ActionForm action={createQuotationAction} submitLabel="Save quotation" pendingLabel="Saving…">
            <input type="hidden" name="businessId" value={businessId} />
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Customer</span>
              <select name="customerId" defaultValue="" className={inputClass}>
                <option value="">Walk-in customer</option>
                {customers.map((customer) => (
                  <option key={customer._id} value={customer._id}>{customer.name}</option>
                ))}
              </select>
            </label>

            <LineEditor products={options} mode="sale" />

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Valid until</span>
                <input name="validUntil" type="date" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Delivery date</span>
                <input name="expectedDeliveryAt" type="date" className={inputClass} />
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Payment terms</span>
              <input name="paymentTerms" maxLength={240} placeholder="30% advance, balance on delivery" className={inputClass} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Specifications</span>
              <input name="specifications" maxLength={1000} placeholder="Dimensions, material, finish…" className={inputClass} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
              <input name="notes" maxLength={300} className={inputClass} />
            </label>
          </ActionForm>
        </SectionCard>
      </div>
    </div>
  );
}
