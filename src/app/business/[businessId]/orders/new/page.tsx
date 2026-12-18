import { Suspense } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { SectionCard } from "@/components/admin/Ui";
import { LineEditor, type ProductOption } from "@/components/business/LineEditor";
import { collections } from "@/lib/collections";
import { requireBusinessAccess } from "@/server/auth";
import { createOrderAction } from "@/server/actions/orders";

export default function NewOrderPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewOrder params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function NewOrder({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  await requireBusinessAccess(businessId);

  const { products, parties } = await collections();
  const [productDocs, customers] = await Promise.all([
    products.find({ businessId, status: "active" }).sort({ name: 1 }).limit(500).toArray(),
    parties.find({ businessId, roles: "customer" }).sort({ name: 1 }).limit(300).toArray(),
  ]);

  const options: ProductOption[] = productDocs.map((product) => ({
    id: product._id,
    name: product.name,
    sku: product.sku,
    salePrice: product.salePrice,
    purchasePrice: product.purchasePrice,
    taxRate: product.taxRate,
    stockQty: product.stockQty,
    unit: product.unit,
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Orders
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Capture an order
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            No stock moves and no revenue posts until the order is invoiced.
          </p>
        </div>
        <Link
          href={`/business/${businessId}/orders`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-[11px] font-bold text-ink-500 hover:text-ink-900"
        >
          <Icon name="arrow-right" size={12} className="rotate-180" />
          All orders
        </Link>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_0.6fr]">
        <SectionCard title="Order details" description="Quote or custom order with specs in the notes.">
          <ActionForm action={createOrderAction} submitLabel="Save order" pendingLabel="Saving…">
            <input type="hidden" name="businessId" value={businessId} />
            <div className="grid gap-2.5 sm:grid-cols-3">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Customer</span>
                <select name="customerId" defaultValue="" className={inputClass}>
                  <option value="">Walk-in customer</option>
                  {customers.map((customer) => (
                    <option key={customer._id} value={customer._id}>
                      {customer.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Due date</span>
                <input name="dueDate" type="date" className={inputClass} />
              </label>
            </div>

            <div className="mt-2 border-t border-line pt-3">
              <LineEditor products={options} mode="sale" />
            </div>

            <div className="mt-3 grid gap-2.5 border-t border-line pt-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">
                  Advance received <span className="font-medium text-ink-400">(optional)</span>
                </span>
                <input name="advance" type="number" min="0" step="0.01" placeholder="0.00" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Advance method</span>
                <select name="advanceMethod" defaultValue="cash" className={inputClass}>
                  <option value="cash">Cash</option>
                  <option value="bank">Bank</option>
                  <option value="qr">QR</option>
                </select>
              </label>
            </div>

            <label className="mt-2 block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Specifications / notes</span>
              <textarea
                name="notes"
                rows={2}
                placeholder="Measurements, fabric, delivery instructions…"
                className="w-full resize-none rounded-lg border border-line bg-sand-50 px-2.5 py-2 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none"
              />
            </label>
          </ActionForm>
        </SectionCard>

        <SectionCard title="Order lifecycle">
          <ol className="space-y-2 text-[10.5px] font-semibold text-ink-500">
            {["Confirmed", "In progress", "Ready", "Fulfilled (invoice)", "Closed"].map((step, index) => (
              <li key={step} className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sand-100 text-[8.5px] font-extrabold text-ink-500">
                  {index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
          <p className="mt-3 rounded-xl bg-sand-50 px-3 py-2.5 text-[9.5px] leading-relaxed text-ink-400">
            A new order starts confirmed. Advances stay a customer liability until the invoice is
            issued. Cancelling refunds the recorded advance and keeps the order history.
          </p>
        </SectionCard>
      </div>
    </div>
  );
}
