import { Suspense } from "react";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDateTime } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { requireBusinessAccess } from "@/server/auth";
import {
  adjustStockAction,
  createProductAction,
  postStockCountAction,
  transferStockAction,
} from "@/server/actions/inventory";

export default function InventoryPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Inventory params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Inventory({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  await requireBusinessAccess(businessId);

  const { branches, products, stockBalances, stockMovements } = await collections();
  const [productDocs, movements, branchDocs, balanceDocs] = await Promise.all([
    products.find({ businessId, status: "active" }).sort({ name: 1 }).limit(500).toArray(),
    stockMovements.find({ businessId }).sort({ createdAt: -1 }).limit(15).toArray(),
    branches.find({ businessId }).sort({ isMain: -1, name: 1 }).toArray(),
    stockBalances.find({ businessId }).sort({ productName: 1 }).limit(500).toArray(),
  ]);
  const branchById = new Map(branchDocs.map((branch) => [branch._id, branch]));

  const stockValue = productDocs.reduce((sum, product) => sum + product.stockQty * product.avgCost, 0);
  const lowStock = productDocs.filter(
    (product) => product.reorderLevel > 0 && product.stockQty <= product.reorderLevel,
  );

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Inventory
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Products & stock
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          On-hand quantity is derived from the stock movement ledger. Posted movements are never edited silently.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Products" value={productDocs.length} hint="Active catalogue items" icon="box" />
        <StatCard label="Stock value" value={formatPaisa(stockValue)} hint="At weighted-average cost" icon="wallet" tone="gold" />
        <StatCard label="Low stock" value={lowStock.length} hint="At or below reorder level" icon="alert" tone="sky" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_0.8fr]">
        <SectionCard
          title="Catalogue"
          description="Products and services available at this business."
          action={<Badge tone="brand" dot>{productDocs.length} items</Badge>}
        >
          {productDocs.length === 0 ? (
            <EmptyState icon="box" title="No products yet" body="Add your first product with the form beside this card." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[11px]">
                <thead>
                  <tr className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                    <th className="pb-2">Item</th>
                    <th className="pb-2 text-right">Stock</th>
                    <th className="pb-2 text-right">Sale</th>
                    <th className="pb-2 text-right">Cost</th>
                    <th className="pb-2 text-right">Tax</th>
                    <th className="pb-2 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {productDocs.map((product) => {
                    const low = product.reorderLevel > 0 && product.stockQty <= product.reorderLevel;
                    return (
                      <tr key={product._id} className="align-middle">
                        <td className="py-2.5 pr-3">
                          <p className="font-bold text-ink-900">{product.name}</p>
                          <p className="text-[9px] font-semibold text-ink-400">
                            {product.sku}
                            {product.barcode ? ` · ${product.barcode}` : ""}
                            {product.brand ? ` · ${product.brand}` : ""} ·{" "}
                            {product.kind === "service"
                              ? "Service"
                              : product.category || "Uncategorised"}
                            {product.variantLabel ? ` · ${product.variantLabel}` : ""}
                          </p>
                        </td>
                        <td className={`py-2.5 text-right font-bold ${low ? "text-amber-600" : "text-ink-800"}`}>
                          {product.kind === "service" ? "Service" : `${product.stockQty} ${product.unit}`}
                        </td>
                        <td className="py-2.5 text-right font-semibold text-ink-600">{formatPaisa(product.salePrice)}</td>
                        <td className="py-2.5 text-right font-semibold text-ink-600">{formatPaisa(product.avgCost)}</td>
                        <td className="py-2.5 text-right font-semibold text-ink-600">{product.taxRate}%</td>
                        <td className="py-2.5 text-right font-bold text-ink-800">
                          {formatPaisa(product.stockQty * product.avgCost)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Add product or service" description="One catalogue for POS, purchases, orders and services. Opening stock is recorded as an opening movement, not a fake purchase.">
            <ActionForm action={createProductAction} submitLabel="Add to catalogue" pendingLabel="Saving…">
              <input type="hidden" name="businessId" value={businessId} />
              <div className="grid grid-cols-2 gap-2.5">
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Name</span>
                  <input name="name" required placeholder="Rice 25kg" className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Item type</span>
                  <select name="kind" defaultValue="product" className={inputClass}>
                    <option value="product">Physical product</option>
                    <option value="service">Service</option>
                    <option value="raw_material">Raw material</option>
                    <option value="finished_good">Finished good</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">SKU / code</span>
                  <input name="sku" placeholder="SKU-001" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Barcode</span>
                  <input name="barcode" placeholder="EAN / QR value" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Category</span>
                  <input name="category" placeholder="Grocery" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Brand</span>
                  <input name="brand" placeholder="Optional" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Unit</span>
                  <input name="unit" placeholder="pcs / kg / box" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Tax rate %</span>
                  <input name="taxRate" type="number" min="0" max="100" step="0.01" defaultValue="13" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Sale price (NPR)</span>
                  <input name="salePrice" type="number" min="0" step="0.01" placeholder="0.00" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Wholesale price</span>
                  <input name="wholesalePrice" type="number" min="0" step="0.01" placeholder="Optional" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Cost price (NPR)</span>
                  <input name="purchasePrice" type="number" min="0" step="0.01" placeholder="0.00" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Tax class</span>
                  <input name="taxClassification" placeholder="VAT 13% / Exempt" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Opening qty</span>
                  <input name="openingQty" type="number" min="0" step="0.001" defaultValue="0" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Reorder level</span>
                  <input name="reorderLevel" type="number" min="0" step="1" defaultValue="0" className={inputClass} />
                </label>
                <details className="col-span-2 rounded-xl border border-line bg-white px-3 py-2">
                  <summary className="cursor-pointer text-[10px] font-extrabold text-brand-700">
                    Variants, service pricing and image
                  </summary>
                  <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Service pricing</span>
                      <select name="servicePriceType" defaultValue="fixed" className={inputClass}>
                        <option value="fixed">Fixed</option>
                        <option value="variable">Variable</option>
                        <option value="hourly">Hourly</option>
                        <option value="recurring">Recurring</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Variant of</span>
                      <select name="parentId" defaultValue="" className={inputClass}>
                        <option value="">Not a variant</option>
                        {productDocs.map((product) => (
                          <option key={product._id} value={product._id}>
                            {product.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="col-span-2 block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Variant label</span>
                      <input name="variantLabel" placeholder="Large / Red / 1kg" className={inputClass} />
                    </label>
                    <label className="col-span-2 block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Image URL</span>
                      <input name="imageUrl" placeholder="https://…" className={inputClass} />
                    </label>
                  </div>
                </details>
              </div>
            </ActionForm>
          </SectionCard>

          <SectionCard title="Adjust stock" description="Stock count variance, damage or correction. Always logged.">
            <ActionForm action={adjustStockAction} submitLabel="Post adjustment" pendingLabel="Posting…">
              <input type="hidden" name="businessId" value={businessId} />
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Product</span>
                <select name="productId" required className={inputClass}>
                  <option value="">Select product…</option>
                  {productDocs.map((product) => (
                    <option key={product._id} value={product._id}>
                      {product.name} ({product.stockQty} {product.unit})
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-1 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Qty (+ / −)</span>
                  <input name="qty" type="number" step="0.001" required placeholder="-2" className={inputClass} />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Reason</span>
                <input name="reason" placeholder="Stock count variance" className={inputClass} />
              </label>
            </ActionForm>
          </SectionCard>

          <SectionCard title="Transfer stock" description="Move stock between a branch and a warehouse. The business total does not change.">
            {branchDocs.length < 2 ? (
              <p className="rounded-xl bg-sand-50 px-3 py-2.5 text-[10.5px] leading-relaxed text-ink-400">
                Add a second branch or warehouse first, then you can transfer stock between them.
              </p>
            ) : (
              <ActionForm action={transferStockAction} submitLabel="Transfer" pendingLabel="Transferring…">
                <input type="hidden" name="businessId" value={businessId} />
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">From</span>
                    <select name="fromBranchId" required className={inputClass}>
                      {branchDocs.map((branch) => (
                        <option key={branch._id} value={branch._id}>{branch.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">To</span>
                    <select name="toBranchId" required className={inputClass}>
                      {branchDocs.map((branch) => (
                        <option key={branch._id} value={branch._id}>{branch.name}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Product</span>
                  <select name="productId" required className={inputClass}>
                    <option value="">Select product…</option>
                    {productDocs.map((product) => (
                      <option key={product._id} value={product._id}>{product.name} ({product.stockQty} {product.unit})</option>
                    ))}
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Quantity</span>
                    <input name="qty" type="number" min="0.001" step="0.001" required className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Note</span>
                    <input name="note" maxLength={140} placeholder="Optional" className={inputClass} />
                  </label>
                </div>
              </ActionForm>
            )}
          </SectionCard>

          <SectionCard title="Stock count" description="Enter what you physically counted. A variance posts an adjustment.">
            <ActionForm action={postStockCountAction} submitLabel="Post count" pendingLabel="Posting…">
              <input type="hidden" name="businessId" value={businessId} />
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Location</span>
                <select name="branchId" required className={inputClass}>
                  {branchDocs.map((branch) => (
                    <option key={branch._id} value={branch._id}>
                      {branch.name}{branch.kind === "warehouse" ? " (warehouse)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Product</span>
                <select name="productId" required className={inputClass}>
                  <option value="">Select product…</option>
                  {productDocs.map((product) => (
                    <option key={product._id} value={product._id}>{product.name}</option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Counted qty</span>
                  <input name="countedQty" type="number" min="0" step="0.001" required className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Note</span>
                  <input name="note" maxLength={140} placeholder="Shelf count" className={inputClass} />
                </label>
              </div>
            </ActionForm>
          </SectionCard>

          <SectionCard title="Recent stock movements" description="The last 15 entries in the ledger.">
            {movements.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No movements yet.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {movements.map((movement) => (
                  <li key={movement._id} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[9px] font-extrabold ${movement.qty >= 0 ? "bg-brand-50 text-brand-700" : "bg-amber-50 text-amber-700"}`}>
                      {movement.qty >= 0 ? "+" : "−"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">{movement.productName}</p>
                      <p className="truncate text-[8.5px] font-semibold text-ink-400">
                        {movement.type.replace(/_/g, " ")}
                        {movement.branchId && branchById.get(movement.branchId)
                          ? ` · ${branchById.get(movement.branchId)!.name}`
                          : ""}
                        {movement.referenceNumber ? ` · ${movement.referenceNumber}` : ""}
                        {movement.batchNo ? ` · batch ${movement.batchNo}` : ""}
                        {movement.expiryDate
                          ? ` · exp ${movement.expiryDate.toISOString().slice(0, 10)}`
                          : ""}
                        {" · "}
                        {formatDateTime(movement.createdAt)}
                      </p>
                    </div>
                    <span className="text-[10.5px] font-extrabold text-ink-700">{movement.qty}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>

      <SectionCard
        title="Stock by location"
        description="Physical, reserved and available quantity per branch or warehouse. Product totals above remain the sales ledger."
        action={<Badge tone="neutral">{balanceDocs.length} rows</Badge>}
      >
        {balanceDocs.length === 0 ? (
          <EmptyState
            icon="building"
            title="No location balances yet"
            body="A location row is created the first time you transfer, count or reserve stock there."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[11px]">
              <thead>
                <tr className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                  <th className="pb-2">Location</th>
                  <th className="pb-2">Item</th>
                  <th className="pb-2 text-right">Physical</th>
                  <th className="pb-2 text-right">Reserved</th>
                  <th className="pb-2 text-right">Available</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {balanceDocs.map((balance) => {
                  const branch = branchById.get(balance.branchId);
                  return (
                    <tr key={balance._id}>
                      <td className="py-2.5 pr-3 font-bold text-ink-800">
                        {branch?.name ?? "Unknown location"}
                        {branch?.kind === "warehouse" && (
                          <span className="ml-1.5 rounded bg-sand-100 px-1.5 py-0.5 text-[8px] font-bold text-ink-400">
                            Warehouse
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-ink-600">{balance.productName}</td>
                      <td className="py-2.5 text-right font-bold text-ink-800">{balance.qty}</td>
                      <td className="py-2.5 text-right font-semibold text-amber-600">{balance.reservedQty}</td>
                      <td className="py-2.5 text-right font-extrabold text-brand-700">
                        {balance.qty - balance.reservedQty}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <p className="flex items-start gap-1.5 text-[9.5px] leading-relaxed text-ink-400">
        <Icon name="shield" size={11} className="mt-0.5 shrink-0" />
        Every business sees only its own catalogue, stock and movements. Quantities are checked on the server before stock leaves.
      </p>
    </div>
  );
}
