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
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { canManageInventory, requireBusinessAccess } from "@/server/auth";
import {
  cancelWorkOrderAction,
  completeWorkOrderAction,
  createBomAction,
  createWorkOrderAction,
  recordQualityAction,
  startWorkOrderAction,
} from "@/server/actions/production";

export default function ProductionPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Production params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const statusTone: Record<string, BadgeTone> = {
  planned: "neutral",
  in_progress: "sky",
  quality_check: "amber",
  completed: "brand",
  cancelled: "red",
};

async function Production({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);
  const canManage = canManageInventory(membership);

  const { boms, orders, products, workOrders } = await collections();
  const [productDocs, bomDocs, workOrderDocs, orderDocs] = await Promise.all([
    products.find({ businessId, status: "active" }).sort({ name: 1 }).limit(500).toArray(),
    boms.find({ businessId, status: "active" }).sort({ createdAt: -1 }).limit(100).toArray(),
    workOrders.find({ businessId }).sort({ createdAt: -1 }).limit(100).toArray(),
    orders
      .find({ businessId, status: { $nin: ["closed", "cancelled", "fulfilled"] } })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray(),
  ]);

  const inProgress = workOrderDocs.filter(
    (doc) => doc.status === "in_progress" || doc.status === "quality_check",
  ).length;
  const completed = workOrderDocs.filter((doc) => doc.status === "completed");
  const totalProductionCost = completed.reduce((sum, doc) => sum + doc.totalCost, 0);
  const wipValue = workOrderDocs
    .filter((doc) => doc.status === "in_progress" || doc.status === "quality_check")
    .reduce((sum, doc) => sum + doc.materialCost, 0);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Production
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Manufacturing &amp; work orders
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Define what a product needs, consume real stock, and book finished goods at their actual cost.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Bills of materials" value={bomDocs.length} hint="Active recipes" icon="layers" />
        <StatCard label="In progress" value={inProgress} hint="Started or awaiting quality" icon="clock" tone="sky" />
        <StatCard label="Completed" value={completed.length} hint="Finished work orders" icon="check" tone="gold" />
        <StatCard label="Production cost" value={formatPaisa(totalProductionCost)} hint="Completed orders" icon="wallet" tone="violet" />
        <StatCard label="Work in progress" value={formatPaisa(wipValue)} hint="Materials issued, not finished" icon="clock" tone="sky" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <SectionCard
          title="Work orders"
          description="Material is consumed at its real average cost when you start."
          action={<Badge tone="neutral">{workOrderDocs.length} total</Badge>}
        >
          {workOrderDocs.length === 0 ? (
            <EmptyState
              icon="layers"
              title="No work orders"
              body="Create a bill of materials, then a work order to produce it."
            />
          ) : (
            <ul className="divide-y divide-line/70">
              {workOrderDocs.map((doc) => (
                <li key={doc._id} className="space-y-2 py-3.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-bold text-ink-900">
                        {doc.productName}
                        <span className="font-mono text-[9px] font-bold text-ink-400">{doc.workOrderNumber}</span>
                      </p>
                      <p className="text-[9.5px] font-semibold text-ink-400">
                        Planned {doc.qtyPlanned}
                        {doc.qtyProduced > 0 ? ` · produced ${doc.qtyProduced}` : ""}
                        {doc.assignedTo ? ` · ${doc.assignedTo}` : ""}
                        {doc.orderNumber ? ` · order ${doc.orderNumber}` : ""}
                        {" · "}{formatDate(doc.createdAt)}
                      </p>
                    </div>
                    <Badge tone={statusTone[doc.status] ?? "neutral"}>{doc.status.replace(/_/g, " ")}</Badge>
                  </div>

                  <p className="text-[9.5px] leading-relaxed text-ink-400">
                    Material {formatPaisa(doc.materialCost)} · labour {formatPaisa(doc.labourCost)} ·
                    overhead {formatPaisa(doc.overheadCost)}
                    {doc.status === "completed"
                      ? ` · total ${formatPaisa(doc.totalCost)} · unit ${formatPaisa(doc.unitCost)}`
                      : ""}
                    {doc.wastageQty > 0 ? ` · wastage ${doc.wastageQty}` : ""}
                  </p>

                  {doc.materials.length > 0 && (
                    <p className="rounded-lg bg-sand-50 px-2.5 py-1.5 text-[9px] font-semibold text-ink-500">
                      {doc.materials
                        .map((material) => `${material.name} ${material.qtyUsed || material.qtyPlanned}`)
                        .join(" · ")}
                    </p>
                  )}

                  {canManage && doc.status !== "completed" && doc.status !== "cancelled" && (
                    <details className="rounded-xl border border-line bg-sand-50/60 px-2.5 py-2">
                      <summary className="cursor-pointer text-[9.5px] font-extrabold text-brand-700">
                        Manage production
                      </summary>
                      <div className="mt-2 space-y-2.5">
                        {doc.status === "planned" && (
                          <>
                            <ActionForm action={startWorkOrderAction} submitLabel="Start & consume materials" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                              <input type="hidden" name="businessId" value={businessId} />
                              <input type="hidden" name="workOrderId" value={doc._id} />
                            </ActionForm>
                            <ActionForm action={cancelWorkOrderAction} submitLabel="Cancel work order" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                              <input type="hidden" name="businessId" value={businessId} />
                              <input type="hidden" name="workOrderId" value={doc._id} />
                            </ActionForm>
                          </>
                        )}

                        {(doc.status === "in_progress" || doc.status === "quality_check") && (
                          <>
                            <ActionForm action={recordQualityAction} submitLabel="Save quality result" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                              <input type="hidden" name="businessId" value={businessId} />
                              <input type="hidden" name="workOrderId" value={doc._id} />
                              <div className="grid grid-cols-2 gap-2">
                                <select name="result" defaultValue="passed" className={inputClass}>
                                  <option value="passed">Quality passed</option>
                                  <option value="failed">Quality failed</option>
                                </select>
                                <input name="note" maxLength={300} placeholder="Inspection note" className={inputClass} />
                              </div>
                            </ActionForm>

                            <ActionForm action={completeWorkOrderAction} submitLabel="Complete & book finished goods" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                              <input type="hidden" name="businessId" value={businessId} />
                              <input type="hidden" name="workOrderId" value={doc._id} />
                              <div className="grid grid-cols-2 gap-2">
                                <label className="block">
                                  <span className="mb-1 block text-[9px] font-bold text-ink-600">Produced qty</span>
                                  <input name="qtyProduced" type="number" min="0.001" step="0.001" defaultValue={doc.qtyPlanned} className={inputClass} />
                                </label>
                                <label className="block">
                                  <span className="mb-1 block text-[9px] font-bold text-ink-600">Wastage qty</span>
                                  <input name="wastageQty" type="number" min="0" step="0.001" defaultValue="0" className={inputClass} />
                                </label>
                                <label className="block">
                                  <span className="mb-1 block text-[9px] font-bold text-ink-600">Labour cost</span>
                                  <input name="labourCost" type="number" min="0" step="0.01" placeholder={String(doc.labourCost / 100)} className={inputClass} />
                                </label>
                                <label className="block">
                                  <span className="mb-1 block text-[9px] font-bold text-ink-600">Overhead cost</span>
                                  <input name="overheadCost" type="number" min="0" step="0.01" placeholder={String(doc.overheadCost / 100)} className={inputClass} />
                                </label>
                              </div>
                            </ActionForm>
                          </>
                        )}
                      </div>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Bill of materials" description="What one run needs. Use the raw materials from your catalogue.">
            {canManage ? (
              <ActionForm action={createBomAction} submitLabel="Save BOM" pendingLabel="Saving…">
                <input type="hidden" name="businessId" value={businessId} />
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Finished product</span>
                  <select name="productId" required className={inputClass}>
                    <option value="">Select product…</option>
                    {productDocs.map((product) => (
                      <option key={product._id} value={product._id}>{product.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Output quantity per run</span>
                  <input name="outputQty" type="number" min="0.001" step="0.001" defaultValue="1" className={inputClass} />
                </label>
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold text-ink-600">Components</p>
                  {[0, 1, 2, 3].map((index) => (
                    <div key={index} className="grid grid-cols-[1fr_90px] gap-1.5">
                      <select name="componentProductId" className={inputClass}>
                        <option value="">Component…</option>
                        {productDocs.map((product) => (
                          <option key={product._id} value={product._id}>{product.name}</option>
                        ))}
                      </select>
                      <input name="componentQty" type="number" min="0" step="0.001" placeholder="Qty" className={inputClass} />
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Labour cost</span>
                    <input name="labourCost" type="number" min="0" step="0.01" defaultValue="0" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Overhead cost</span>
                    <input name="overheadCost" type="number" min="0" step="0.01" defaultValue="0" className={inputClass} />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                  <input name="notes" maxLength={300} className={inputClass} />
                </label>
              </ActionForm>
            ) : (
              <p className="text-[10.5px] text-ink-400">Your role cannot define production.</p>
            )}
          </SectionCard>

          <SectionCard title="New work order" description="Link it to a customer order when it is made to order.">
            {canManage && bomDocs.length > 0 ? (
              <ActionForm action={createWorkOrderAction} submitLabel="Create work order" pendingLabel="Creating…">
                <input type="hidden" name="businessId" value={businessId} />
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Bill of materials</span>
                  <select name="bomId" required className={inputClass}>
                    {bomDocs.map((bom) => (
                      <option key={bom._id} value={bom._id}>{bom.productName} · out {bom.outputQty}</option>
                    ))}
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Quantity</span>
                    <input name="qtyPlanned" type="number" min="0.001" step="0.001" defaultValue="1" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Assigned to</span>
                    <input name="assignedTo" maxLength={80} placeholder="Staff name" className={inputClass} />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Customer order (optional)</span>
                  <select name="orderId" defaultValue="" className={inputClass}>
                    <option value="">No order</option>
                    {orderDocs.map((order) => (
                      <option key={order._id} value={order._id}>{order.orderNumber} · {order.customerName}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                  <input name="notes" maxLength={300} placeholder="Dimensions, material choice…" className={inputClass} />
                </label>
              </ActionForm>
            ) : (
              <p className="text-[10.5px] leading-relaxed text-ink-400">
                {canManage
                  ? "Save a bill of materials first."
                  : "Your role cannot create work orders."}
              </p>
            )}
          </SectionCard>
        </div>
      </div>

      <SectionCard title="Recipes" description="Active bills of materials.">
        {bomDocs.length === 0 ? (
          <p className="text-[10.5px] text-ink-400">No bills of materials yet.</p>
        ) : (
          <ul className="divide-y divide-line/70">
            {bomDocs.map((bom) => (
              <li key={bom._id} className="py-2.5 first:pt-0 last:pb-0">
                <p className="text-[11px] font-bold text-ink-900">
                  {bom.productName} <span className="font-semibold text-ink-400">· {bom.outputQty} out per run</span>
                </p>
                <p className="text-[9px] font-semibold text-ink-400">
                  {bom.components.map((component) => `${component.name} × ${component.qty}`).join(" · ")}
                  {bom.labourCost > 0 ? ` · labour ${formatPaisa(bom.labourCost)}` : ""}
                  {bom.overheadCost > 0 ? ` · overhead ${formatPaisa(bom.overheadCost)}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
