import { Suspense } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { SectionCard } from "@/components/admin/Ui";
import { LineEditor, type ProductOption } from "@/components/business/LineEditor";
import { PaymentSplitEditor } from "@/components/business/PaymentSplitEditor";
import { collections } from "@/lib/collections";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";
import { createProductAction } from "@/server/actions/inventory";
import { createPartyAction } from "@/server/actions/parties";
import { createSaleAction } from "@/server/actions/sales";

export default function NewSalePage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewSale params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function NewSale({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { business } = await requireBusinessAccess(businessId);

  const { branches, products, parties } = await collections();
  const [productDocs, customers, branchDocs] = await Promise.all([
    products.find({ businessId, status: "active" }).sort({ name: 1 }).limit(500).toArray(),
    parties.find({ businessId, roles: "customer" }).sort({ name: 1 }).limit(300).toArray(),
    branches.find({ businessId, status: "active" }).sort({ isMain: -1, name: 1 }).toArray(),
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Sales
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            New sale / POS
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            {business.name} · scanning, discounts, VAT and payment in one checkout.
          </p>
        </div>
        <Link
          href={`/business/${businessId}/sales`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-[11px] font-bold text-ink-500 hover:text-ink-900"
        >
          <Icon name="arrow-right" size={12} className="rotate-180" />
          Invoice register
        </Link>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.45fr_0.55fr]">
        <SectionCard title="Checkout" description="Stock is validated on the server before the invoice is posted.">
          <div className="mb-3 grid gap-2 sm:grid-cols-2">
            <details className="rounded-xl border border-line bg-sand-50 px-3 py-2">
              <summary className="text-[10.5px] font-extrabold text-brand-700">
                + New product (not in the list?)
              </summary>
              <div className="mt-2">
                <ActionForm action={createProductAction} submitLabel="Add product" pendingLabel="Saving…" className="space-y-2">
                  <input type="hidden" name="businessId" value={businessId} />
                  <input type="hidden" name="kind" value="product" />
                  <input name="name" required placeholder="Product name" className={inputClass} />
                  <div className="grid grid-cols-2 gap-2">
                    <input name="salePrice" type="number" min="0" step="0.01" placeholder="Sale price" className={inputClass} />
                    <input name="purchasePrice" type="number" min="0" step="0.01" placeholder="Cost price" className={inputClass} />
                    <input name="unit" placeholder="Unit (pcs)" className={inputClass} />
                    <input name="taxRate" type="number" min="0" max="100" step="0.01" defaultValue="13" aria-label="Tax rate %" className={inputClass} />
                  </div>
                </ActionForm>
              </div>
            </details>

            <details className="rounded-xl border border-line bg-sand-50 px-3 py-2">
              <summary className="text-[10.5px] font-extrabold text-brand-700">
                + New customer
              </summary>
              <div className="mt-2">
                <ActionForm action={createPartyAction} submitLabel="Add customer" pendingLabel="Saving…" className="space-y-2">
                  <input type="hidden" name="businessId" value={businessId} />
                  <input type="hidden" name="partyType" value="customer" />
                  <input name="name" required placeholder="Customer name" className={inputClass} />
                  <div className="grid grid-cols-2 gap-2">
                    <input name="phone" placeholder="Phone" className={inputClass} />
                    <input name="pan" placeholder="PAN (optional)" className={inputClass} />
                  </div>
                </ActionForm>
              </div>
            </details>
          </div>

          <ActionForm action={createSaleAction} submitLabel="Post sale & open invoice" pendingLabel="Posting…">
            <input type="hidden" name="businessId" value={businessId} />
            <div className="grid gap-2.5 sm:grid-cols-3">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Customer</span>
                <select name="customerId" defaultValue="" className={inputClass}>
                  <option value="">Walk-in customer</option>
                  {customers.map((customer) => (
                    <option key={customer._id} value={customer._id}>
                      {customer.name} · {formatPaisa(customer.balance)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Invoice date</span>
                <input name="date" type="date" className={inputClass} />
              </label>
              <label className="block sm:col-span-3">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Selling location</span>
                <select name="branchId" defaultValue={branchDocs[0]?._id ?? ""} className={inputClass}>
                  {branchDocs.map((branch) => (
                    <option key={branch._id} value={branch._id}>
                      {branch.name}{branch.kind === "warehouse" ? " (warehouse)" : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-2 border-t border-line pt-3">
              <LineEditor products={options} mode="sale" />
            </div>

            <div className="mt-3 border-t border-line pt-3">
              <PaymentSplitEditor />
            </div>

            <div className="mt-3 grid gap-2.5 border-t border-line pt-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Payment</span>
                <select name="paymentMethod" defaultValue="cash" className={inputClass}>
                  <option value="cash">Cash</option>
                  <option value="bank">Bank</option>
                  <option value="qr">QR</option>
                  <option value="wallet">Wallet</option>
                  <option value="fonepay">Fonepay</option>
                  <option value="credit">Credit (Khata)</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">
                  Paid now <span className="font-medium text-ink-400">(blank = full)</span>
                </span>
                <input name="paidAmount" type="number" min="0" step="0.01" placeholder="0.00" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                <input name="notes" placeholder="Optional" className={inputClass} />
              </label>
            </div>
            <p className="text-[9px] leading-relaxed text-ink-400">
              A credit sale needs a customer. The unpaid amount goes to their Khata automatically.
              The payer shown by a wallet or Fonepay is not automatically the invoice
              recipient: the customer selected above is who the invoice is billed to.
            </p>
          </ActionForm>
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Bill in 4 steps">
            <ol className="space-y-2 text-[10.5px] leading-relaxed text-ink-600">
              {[
                "Choose the customer, or keep it as a walk-in sale.",
                "Scan a barcode or pick items, then set the quantity.",
                "Enter the payment: one method or split across several.",
                "Post the sale and open the invoice for print or QR.",
              ].map((step, index) => (
                <li key={step} className="flex items-start gap-2">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-ink-950 text-[8px] font-extrabold text-white">
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
            <p className="mt-3 rounded-xl bg-brand-50 px-3 py-2 text-[9.5px] leading-relaxed text-brand-800">
              Missing an item or a customer? Use “+ New product” or “+ New customer”
              at the top of the checkout. You never have to leave this page.
            </p>
          </SectionCard>

          <SectionCard title="What posting does">
            <ul className="space-y-2.5 text-[10.5px] leading-relaxed text-ink-500">
              {[
                "Allocates the next invoice number atomically (no duplicates under concurrent checkout).",
                "Moves stock out at weighted-average cost and posts a separate cost-of-goods journal.",
                "Debits cash/bank/receivable and credits sales revenue plus output VAT.",
                "Adds any unpaid balance to the customer's Khata.",
                "Keeps the invoice snapshot immutable; corrections use a void + reversing entry.",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                    <Icon name="check" size={9} />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-4 rounded-xl bg-sand-50 px-3 py-2.5 text-[9.5px] leading-relaxed text-ink-400">
              Live Fonepay QR verification is gated on official provider approval. The QR option records
              the method and reconciles like any other payment until that integration lands.
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
