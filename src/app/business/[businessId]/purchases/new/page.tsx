import { Suspense } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { SectionCard } from "@/components/admin/Ui";
import { LineEditor, type ProductOption } from "@/components/business/LineEditor";
import { collections } from "@/lib/collections";
import { requireBusinessAccess } from "@/server/auth";
import { createPartyAction } from "@/server/actions/parties";
import { createPurchaseAction } from "@/server/actions/purchases";

export default function NewPurchasePage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewPurchase params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function NewPurchase({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  await requireBusinessAccess(businessId);

  const { branches, products, parties } = await collections();
  const [productDocs, suppliers, branchDocs] = await Promise.all([
    products.find({ businessId, status: "active" }).sort({ name: 1 }).limit(500).toArray(),
    parties.find({ businessId, roles: "supplier" }).sort({ name: 1 }).limit(300).toArray(),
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
            Purchases
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Record a purchase
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            Goods receipt, supplier invoice, stock-in and VAT in one posting.
          </p>
        </div>
        <Link
          href={`/business/${businessId}/purchases`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-[11px] font-bold text-ink-500 hover:text-ink-900"
        >
          <Icon name="arrow-right" size={12} className="rotate-180" />
          Purchase book
        </Link>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_0.6fr]">
        <SectionCard title="Bill details" description="Prices are VAT-exclusive; tax is added per line.">
          <details className="mb-3 rounded-xl border border-line bg-sand-50 px-3 py-2">
            <summary className="text-[10.5px] font-extrabold text-brand-700">
              + New supplier (not in the list?)
            </summary>
            <div className="mt-2">
              <ActionForm action={createPartyAction} submitLabel="Add supplier" pendingLabel="Saving…" className="space-y-2">
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="partyType" value="supplier" />
                <input name="name" required placeholder="Supplier / shop name" className={inputClass} />
                <div className="grid grid-cols-2 gap-2">
                  <input name="phone" placeholder="Phone" className={inputClass} />
                  <input name="pan" placeholder="PAN / VAT" className={inputClass} />
                </div>
              </ActionForm>
            </div>
          </details>

          <ActionForm action={createPurchaseAction} submitLabel="Post purchase" pendingLabel="Posting…">
            <input type="hidden" name="businessId" value={businessId} />
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Supplier</span>
                <select name="supplierId" defaultValue="" className={inputClass}>
                  <option value="">No account / walk-in supplier</option>
                  {suppliers.map((supplier) => (
                    <option key={supplier._id} value={supplier._id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">
                  Supplier name <span className="font-medium text-ink-400">(if no account)</span>
                </span>
                <input name="supplierName" placeholder="Koshi Distributors" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Supplier PAN</span>
                <input name="supplierPan" maxLength={40} placeholder="123456789" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Goods</span>
                <select name="goodsType" defaultValue="domestic" className={inputClass}>
                  <option value="domestic">Domestic</option>
                  <option value="imported">Imported</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Input VAT</span>
                <select name="inputVatEligible" defaultValue="yes" className={inputClass}>
                  <option value="yes">Claimable (valid invoice)</option>
                  <option value="no">Not claimable</option>
                </select>
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-line bg-sand-50 px-2.5 py-2 text-[10px] font-bold text-ink-600">
                <input type="checkbox" name="capitalGoods" className="h-3.5 w-3.5 accent-brand-600" />
                Capital goods
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Supplier invoice no.</span>
                <input name="supplierInvoiceNumber" required placeholder="A-1023" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Bill date</span>
                <input name="date" type="date" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Supplier invoice date</span>
                <input name="supplierInvoiceDate" type="date" className={inputClass} />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Receive into</span>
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
              <LineEditor products={options} mode="purchase" />
            </div>

            <div className="mt-3 grid gap-2.5 border-t border-line pt-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Payment</span>
                <select name="paymentMethod" defaultValue="cash" className={inputClass}>
                  <option value="cash">Cash</option>
                  <option value="bank">Bank</option>
                  <option value="qr">QR</option>
                  <option value="credit">Credit (pay later)</option>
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
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Transport cost</span>
                <input name="transportCost" type="number" min="0" step="0.01" placeholder="0.00" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Other charges</span>
                <input name="otherCharges" type="number" min="0" step="0.01" placeholder="0.00" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Credit due date</span>
                <input name="dueDate" type="date" className={inputClass} />
              </label>
            </div>
          </ActionForm>
        </SectionCard>

        <SectionCard title="Posting rules">
          <ul className="space-y-2.5 text-[10.5px] leading-relaxed text-ink-500">
            {[
              "Stock increases at the invoiced cost; weighted-average cost is recalculated.",
              "A credit bill increases the supplier payable and their Khata balance.",
              "Input VAT is posted separately and only counts with a valid bill.",
              "The same supplier invoice number cannot be posted twice.",
              "Every purchase writes one balanced journal: inventory + VAT = cash/bank + payable.",
              "Transport is added to inventory value; other charges go to expenses.",
              "Invoice scanning/OCR is not posted automatically: any extracted data must be checked by a person first.",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                  <Icon name="check" size={9} />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>
    </div>
  );
}
