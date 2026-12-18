import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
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
import { formatDate, formatDateTime, titleCase } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { canPostDocuments, requireBusinessAccess } from "@/server/auth";
import { settleAccountAction } from "@/server/actions/payments";
import {
  linkCustomerIdentityAction,
  unlinkCustomerIdentityAction,
} from "@/server/actions/customer-identities";
import {
  updateCustomerTermsAction,
  updateSupplierTermsAction,
} from "@/server/actions/parties";

export default function SupplierPage({
  params,
}: {
  params: Promise<{ businessId: string; partyId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Supplier params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const caseStatusTone: Record<string, BadgeTone> = {
  open: "neutral",
  invoice_requested: "sky",
  supplier_responded: "violet",
  partially_resolved: "amber",
  resolved: "brand",
  unresolved: "red",
  escalated: "amber",
};

async function Supplier({
  params,
}: {
  params: Promise<{ businessId: string; partyId: string }>;
}) {
  const { businessId, partyId } = await params;
  const { membership } = await requireBusinessAccess(businessId);

  const { parties, purchases, payments, missingBillCases, sales, orders, serviceContracts } =
    await collections();
  const party = await parties.findOne({ _id: partyId, businessId });
  if (!party) notFound();

  const isCustomer = party.roles.includes("customer");
  const isSupplier = party.roles.includes("supplier");

  const [
    purchaseDocs,
    paymentDocs,
    cases,
    saleDocs,
    orderDocs,
    contractDocs,
  ] = await Promise.all([
    purchases
      .find({
        businessId,
        $or: [{ supplierId: party._id }, { supplierName: party.name }],
      })
      .sort({ date: -1 })
      .limit(100)
      .toArray(),
    payments
      .find({ businessId, partyId: party._id })
      .sort({ date: -1 })
      .limit(100)
      .toArray(),
    missingBillCases
      .find({ businessId, supplierName: party.name })
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray(),
    sales
      .find({
        businessId,
        $or: [{ customerId: party._id }, { customerName: party.name }],
      })
      .sort({ date: -1 })
      .limit(100)
      .toArray(),
    orders
      .find({
        businessId,
        $or: [{ customerId: party._id }, { customerName: party.name }],
      })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray(),
    serviceContracts
      .find({
        businessId,
        $or: [{ customerId: party._id }, { customerName: party.name }],
      })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray(),
  ]);

  const canEdit = canPostDocuments(membership);
  const owedToSupplier = Math.max(0, -party.balance);
  const owedBySupplier = Math.max(0, party.balance);
  const purchaseTotal = purchaseDocs.reduce((sum, doc) => sum + doc.total, 0);
  const paidTotal = paymentDocs
    .filter((doc) => doc.direction === "out")
    .reduce((sum, doc) => sum + doc.amount, 0);
  const salesTotal = saleDocs.reduce((sum, doc) => sum + doc.total, 0);
  const receivedTotal = paymentDocs
    .filter((doc) => doc.direction === "in")
    .reduce((sum, doc) => sum + doc.amount, 0);
  const openOrderCount = orderDocs.filter(
    (doc) => !["closed", "cancelled", "fulfilled"].includes(doc.status),
  ).length;

  const termsDays = party.paymentTermsDays ?? party.creditDays ?? 30;
  const isOverdue = (date: Date) =>
    new Date(date.getTime() + termsDays * 24 * 60 * 60 * 1000) < new Date();
  const openSales = saleDocs.filter(
    (doc) => doc.status === "posted" && doc.total > doc.paidAmount,
  );
  const openPurchases = purchaseDocs.filter(
    (doc) => doc.kind !== "return" && doc.total > doc.paidAmount,
  );
  const customerOverdue = openSales
    .filter((doc) => isOverdue(doc.date))
    .reduce((sum, doc) => sum + (doc.total - doc.paidAmount), 0);
  const supplierOverdue = openPurchases
    .filter((doc) => isOverdue(doc.date))
    .reduce((sum, doc) => sum + (doc.total - doc.paidAmount), 0);
  const upcomingPayments = openPurchases
    .filter((doc) => doc.dueDate && doc.dueDate >= new Date())
    .sort((a, b) => (a.dueDate?.getTime() ?? 0) - (b.dueDate?.getTime() ?? 0))
    .slice(0, 3);

  const suppliedMap = new Map<
    string,
    { name: string; qty: number; value: number; last: Date }
  >();
  for (const purchase of purchaseDocs) {
    for (const line of purchase.lines) {
      const key = line.productId || line.name;
      const row = suppliedMap.get(key) ?? {
        name: line.name,
        qty: 0,
        value: 0,
        last: purchase.date,
      };
      row.qty += line.qty;
      row.value += line.total;
      if (purchase.date > row.last) row.last = purchase.date;
      suppliedMap.set(key, row);
    }
  }
  const supplied = [...suppliedMap.values()]
    .sort((a, b) => b.value - a.value)
    .slice(0, 12);

  const statement = [
    ...(isSupplier
      ? purchaseDocs.map((doc) => ({
          at: doc.date,
          kind: "purchase" as const,
          label: `Purchase ${doc.invoiceNumber}`,
          amount: doc.total,
        }))
      : []),
    ...(isCustomer
      ? saleDocs.map((doc) => ({
          at: doc.date,
          kind: "sale" as const,
          label: `Sale ${doc.invoiceNumber}`,
          amount: doc.total,
        }))
      : []),
    ...paymentDocs.map((doc) => {
      const reduces = isSupplier ? doc.direction === "out" : doc.direction === "in";
      return {
        at: doc.date,
        kind: "payment" as const,
        label: `${doc.direction === "out" ? "Paid" : "Received"} · ${doc.method}`,
        amount: reduces ? -doc.amount : doc.amount,
      };
    }),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  const statementRows = statement.map((row, index) => ({
    ...row,
    running: statement
      .slice(0, index + 1)
      .reduce((sum, entry) => sum + entry.amount, 0),
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            {isCustomer && isSupplier
              ? "Customer & supplier"
              : isCustomer
                ? "Customer"
                : "Supplier"}
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            {party.name}
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            {party.contactName || "No contact person"} ·{" "}
            {party.phone || party.email || "No contact details"}
            {party.pan ? ` · PAN/VAT ${party.pan}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {party.roles.map((role) => (
            <Badge key={role} tone={role === "supplier" ? "amber" : "sky"}>
              {titleCase(role)}
            </Badge>
          ))}
          <Link
            href={`/business/${businessId}/khata`}
            className="rounded-lg border border-line bg-white px-3 py-1.5 text-[10.5px] font-bold text-ink-500 hover:border-ink-300 hover:text-ink-900"
          >
            ← All parties
          </Link>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={isSupplier ? "You owe" : "To receive"}
          value={formatPaisa(isSupplier ? owedToSupplier : owedBySupplier)}
          hint={
            isSupplier
              ? owedBySupplier > 0
                ? `They owe you ${formatPaisa(owedBySupplier)}`
                : "Outstanding payable"
              : "Outstanding receivable"
          }
          icon="wallet"
          tone="gold"
        />
        {isSupplier && (
          <StatCard label="Purchased (recent)" value={formatPaisa(purchaseTotal)} hint={`${purchaseDocs.length} bills`} icon="truck" />
        )}
        {isCustomer && (
          <StatCard label="Sold (recent)" value={formatPaisa(salesTotal)} hint={`${saleDocs.length} invoices`} icon="receipt" tone="sky" />
        )}
        <StatCard
          label={isSupplier ? "Paid (recent)" : "Received (recent)"}
          value={formatPaisa(isSupplier ? paidTotal : receivedTotal)}
          hint={`${paymentDocs.length} payments`}
          icon="banknote"
          tone="sky"
        />
        {isSupplier && (
          <StatCard label="Missing-bill cases" value={cases.length} hint="Documentation recovery" icon="file" tone="violet" />
        )}
        {isCustomer && (
          <StatCard label="Open orders" value={openOrderCount} hint={`${orderDocs.length} orders total`} icon="layers" tone="violet" />
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_0.85fr]">
        <SectionCard
          title={isCustomer && !isSupplier ? "Customer statement" : "Supplier statement"}
          description={
            isCustomer && !isSupplier
              ? "Sales increase what they owe; payments reduce it. Chronological, most recent 100 records."
              : "Purchases increase what you owe; payments reduce it. Chronological, most recent 100 records."
          }
        >
          {statementRows.length === 0 ? (
            <EmptyState icon="file" title="No history yet" body="Purchases, sales and payments for this party will appear here." />
          ) : (
            <div className="max-h-[340px] overflow-auto">
              <table className="w-full min-w-[480px] text-left text-[10.5px]">
                <thead className="sticky top-0 bg-white">
                  <tr className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                    <th className="pb-2">Date</th>
                    <th className="pb-2">Entry</th>
                    <th className="pb-2 text-right">Amount</th>
                    <th className="pb-2 text-right">Running</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {statementRows.map((row, index) => (
                    <tr key={index}>
                      <td className="py-1.5 pr-2 font-semibold text-ink-400">{formatDate(row.at)}</td>
                      <td className="py-1.5 pr-2 font-bold text-ink-700">{row.label}</td>
                      <td className={`py-1.5 text-right font-bold tabular ${row.amount < 0 ? "text-brand-700" : "text-amber-700"}`}>
                        {row.amount < 0 ? "−" : "+"}{formatPaisa(Math.abs(row.amount))}
                      </td>
                      <td className="py-1.5 text-right font-extrabold text-ink-900 tabular">{formatPaisa(row.running)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        <div className="space-y-4">
          {isCustomer && (
            <SectionCard
              title="Customer Khata"
              description="Open invoices, overdue amount and settlement across several bills."
            >
              <p className="mb-2 text-[9.5px] font-semibold text-ink-400">
                Outstanding {formatPaisa(owedBySupplier)}
                {party.creditLimit ? ` of ${formatPaisa(party.creditLimit)} limit` : ""}
                {customerOverdue > 0 ? ` · overdue ${formatPaisa(customerOverdue)}` : ""}
              </p>
              {openSales.length === 0 ? (
                <p className="text-[10px] text-ink-400">No unpaid customer invoices.</p>
              ) : (
                <ActionForm
                  action={settleAccountAction}
                  submitLabel="Post customer payment"
                  pendingLabel="Posting…"
                >
                  <input type="hidden" name="businessId" value={businessId} />
                  <input type="hidden" name="partyId" value={party._id} />
                  <input type="hidden" name="direction" value="in" />
                  <input type="hidden" name="targetType" value="sale" />
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Received by</span>
                    <select name="method" defaultValue="cash" className={inputClass}>
                      <option value="cash">Cash</option>
                      <option value="bank">Bank</option>
                      <option value="qr">QR</option>
                      <option value="wallet">Wallet</option>
                      <option value="fonepay">Fonepay</option>
                    </select>
                  </label>
                  <div className="space-y-1.5">
                    {openSales.map((sale) => (
                      <div key={sale._id} className="flex items-center gap-2">
                        <input type="hidden" name="allocationTargetId" value={sale._id} />
                        <span className="min-w-0 flex-1 truncate text-[9.5px] font-semibold text-ink-600">
                          {sale.invoiceNumber} · {formatPaisa(sale.total - sale.paidAmount)} due
                          {isOverdue(sale.date) ? " · overdue" : ""}
                        </span>
                        <input
                          name="allocationAmount"
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          aria-label={`Amount for ${sale.invoiceNumber}`}
                          className="h-8 w-24 rounded-lg border border-line bg-white px-2 text-[10px] font-semibold"
                        />
                      </div>
                    ))}
                  </div>
                  <input name="note" maxLength={200} placeholder="Note / receipt number" className={inputClass} />
                </ActionForm>
              )}
            </SectionCard>
          )}

          {isSupplier && (
            <SectionCard
              title="Supplier Khata"
              description="Open bills, payment deadlines and settlement across several invoices."
            >
              <p className="mb-2 text-[9.5px] font-semibold text-ink-400">
                Payable {formatPaisa(owedToSupplier)}
                {party.creditLimit ? ` of ${formatPaisa(party.creditLimit)} limit` : ""}
                {supplierOverdue > 0 ? ` · overdue ${formatPaisa(supplierOverdue)}` : ""}
              </p>
              {upcomingPayments.length > 0 && (
                <p className="mb-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[9px] font-semibold text-amber-800">
                  Next:{" "}
                  {upcomingPayments
                    .map((doc) => `${doc.invoiceNumber} ${formatPaisa(doc.total - doc.paidAmount)} by ${formatDate(doc.dueDate)}`)
                    .join(" · ")}
                </p>
              )}
              {openPurchases.length === 0 ? (
                <p className="text-[10px] text-ink-400">No unpaid supplier bills.</p>
              ) : (
                <ActionForm
                  action={settleAccountAction}
                  submitLabel="Post supplier payment"
                  pendingLabel="Posting…"
                >
                  <input type="hidden" name="businessId" value={businessId} />
                  <input type="hidden" name="partyId" value={party._id} />
                  <input type="hidden" name="direction" value="out" />
                  <input type="hidden" name="targetType" value="purchase" />
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Paid from</span>
                    <select name="method" defaultValue="cash" className={inputClass}>
                      <option value="cash">Cash</option>
                      <option value="bank">Bank</option>
                      <option value="qr">QR</option>
                      <option value="wallet">Wallet</option>
                      <option value="fonepay">Fonepay</option>
                    </select>
                  </label>
                  <div className="space-y-1.5">
                    {openPurchases.map((purchase) => (
                      <div key={purchase._id} className="flex items-center gap-2">
                        <input type="hidden" name="allocationTargetId" value={purchase._id} />
                        <span className="min-w-0 flex-1 truncate text-[9.5px] font-semibold text-ink-600">
                          {purchase.invoiceNumber} · {formatPaisa(purchase.total - purchase.paidAmount)} due
                          {purchase.dueDate ? ` · ${formatDate(purchase.dueDate)}` : ""}
                          {isOverdue(purchase.date) ? " · overdue" : ""}
                        </span>
                        <input
                          name="allocationAmount"
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          aria-label={`Amount for ${purchase.invoiceNumber}`}
                          className="h-8 w-24 rounded-lg border border-line bg-white px-2 text-[10px] font-semibold"
                        />
                      </div>
                    ))}
                  </div>
                  <input name="note" maxLength={200} placeholder="Note / cheque number" className={inputClass} />
                </ActionForm>
              )}
            </SectionCard>
          )}

          <SectionCard title="Credit terms" description="Agreed payment window and limit with this supplier.">
            {canEdit ? (
              <ActionForm action={updateSupplierTermsAction} submitLabel="Save terms" pendingLabel="Saving…" resetOnSuccess={false}>
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="partyId" value={party._id} />
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Contact person</span>
                  <input name="contactName" maxLength={90} defaultValue={party.contactName ?? ""} className={inputClass} />
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Credit days</span>
                    <input name="creditDays" type="number" min="0" max="365" defaultValue={party.creditDays ?? 0} className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Credit limit (NPR)</span>
                    <input name="creditLimit" type="number" min="0" step="0.01" defaultValue={((party.creditLimit ?? 0) / 100).toFixed(2)} className={inputClass} />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                  <input name="supplierNotes" maxLength={500} defaultValue={party.supplierNotes ?? ""} placeholder="Delivery days, discounts, disputes…" className={inputClass} />
                </label>
              </ActionForm>
            ) : (
              <dl className="space-y-2 text-[11px]">
                {[
                  ["Contact", party.contactName || "Not set"],
                  ["Credit days", party.creditDays ? `${party.creditDays} days` : "Not set"],
                  ["Credit limit", party.creditLimit ? formatPaisa(party.creditLimit) : "Not set"],
                  ["Notes", party.supplierNotes || "None"],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3 border-b border-line/60 pb-2 last:border-0 last:pb-0">
                    <dt className="font-semibold text-ink-400">{label}</dt>
                    <dd className="text-right font-bold text-ink-800">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </SectionCard>

          {isCustomer && (
            <SectionCard title="Customer terms" description="Price level, standing discount and payment terms.">
              <ActionForm action={updateCustomerTermsAction} submitLabel="Save customer terms" pendingLabel="Saving…" resetOnSuccess={false}>
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="partyId" value={party._id} />
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Customer type</span>
                    <select name="customerType" defaultValue={party.customerType ?? "regular"} className={inputClass}>
                      <option value="regular">Regular buyer</option>
                      <option value="individual">Individual</option>
                      <option value="business">Business</option>
                      <option value="walk_in">Walk-in</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Price level</span>
                    <select name="priceLevel" defaultValue={party.priceLevel ?? "retail"} className={inputClass}>
                      <option value="retail">Retail</option>
                      <option value="wholesale">Wholesale</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Discount %</span>
                    <input name="discountPercent" type="number" min="0" max="100" step="0.01" defaultValue={party.discountPercent ?? 0} className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Payment terms (days)</span>
                    <input name="paymentTermsDays" type="number" min="0" max="365" defaultValue={party.paymentTermsDays ?? 0} className={inputClass} />
                  </label>
                  <label className="col-span-2 block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Credit limit (NPR)</span>
                    <input name="creditLimit" type="number" min="0" step="0.01" defaultValue={((party.creditLimit ?? 0) / 100).toFixed(2)} className={inputClass} />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                  <input name="customerNotes" maxLength={500} defaultValue={party.customerNotes ?? ""} placeholder="Preferred delivery, special prices…" className={inputClass} />
                </label>
              </ActionForm>
            </SectionCard>
          )}

          {isCustomer && (
            <SectionCard
              title="Saathi Customer ID"
              description="Optional shared billing identity. Only billing details are used."
            >
              {party.saathiCustomerId ? (
                <div className="space-y-2.5">
                  <p className="rounded-xl bg-sand-50 px-3 py-2.5 font-mono text-[10.5px] font-bold text-ink-800">
                    {party.saathiCustomerId}
                  </p>
                  <p className="text-[9.5px] leading-relaxed text-ink-400">
                    The customer shared this billing identity. Unrelated Saathi
                    app data (personal history, health, other businesses) is never
                    visible here.
                  </p>
                  <form action={unlinkCustomerIdentityAction}>
                    <input type="hidden" name="businessId" value={businessId} />
                    <input type="hidden" name="partyId" value={party._id} />
                    <button
                      type="submit"
                      className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[9px] font-bold text-ink-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    >
                      Unlink Customer ID
                    </button>
                  </form>
                </div>
              ) : (
                <ActionForm
                  action={linkCustomerIdentityAction}
                  submitLabel="Link Customer ID"
                  pendingLabel="Linking…"
                >
                  <input type="hidden" name="businessId" value={businessId} />
                  <input type="hidden" name="partyId" value={party._id} />
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">
                      Customer ID
                    </span>
                    <input
                      name="identityId"
                      required
                      minLength={3}
                      maxLength={40}
                      placeholder="SC-XXXX-XXXX"
                      className={inputClass}
                    />
                  </label>
                  <label className="flex items-start gap-2 text-[9.5px] font-semibold leading-relaxed text-ink-500">
                    <input
                      type="checkbox"
                      name="applyBilling"
                      defaultChecked
                      className="mt-0.5 h-3.5 w-3.5 accent-brand-600"
                    />
                    Copy the shared billing address, contact and (only if
                    shared) PAN onto this customer.
                  </label>
                  <p className="text-[9px] leading-relaxed text-ink-400">
                    The customer must have authorized billing sharing. A payer
                    shown by a wallet is never treated as the invoice recipient
                    automatically.
                  </p>
                </ActionForm>
              )}
            </SectionCard>
          )}

          <SectionCard title="Invoice documentation" description="Missing-bill cases linked to this supplier.">
            {cases.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No missing-bill cases for this supplier.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {cases.map((entry) => (
                  <li key={entry._id} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">
                        {entry.productName} · {entry.reference}
                      </p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {entry.qty} units · {formatDateTime(entry.createdAt)}
                      </p>
                    </div>
                    <Badge tone={caseStatusTone[entry.status] ?? "neutral"}>
                      {entry.status.replace(/_/g, " ")}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            <Link
              href={`/business/${businessId}/missing-bills`}
              className="mt-3 inline-flex text-[10px] font-extrabold text-brand-700"
            >
              Request a missing invoice →
            </Link>
          </SectionCard>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Supplied items" description="Aggregated from your purchase bills.">
          {supplied.length === 0 ? (
            <p className="text-[10.5px] text-ink-400">No purchase lines recorded yet.</p>
          ) : (
            <ul className="divide-y divide-line/70">
              {supplied.map((item) => (
                <li key={item.name} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-[10.5px] font-bold text-ink-800">{item.name}</p>
                    <p className="text-[8.5px] font-semibold text-ink-400">
                      {item.qty} units · last {formatDate(item.last)}
                    </p>
                  </div>
                  <span className="text-[10.5px] font-extrabold text-ink-800 tabular">{formatPaisa(item.value)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Recent purchases & payments" description="Newest first.">
          {purchaseDocs.length === 0 && paymentDocs.length === 0 ? (
            <p className="text-[10.5px] text-ink-400">Nothing recorded with this supplier yet.</p>
          ) : (
            <ul className="divide-y divide-line/70">
              {[
                ...purchaseDocs.slice(0, 8).map((doc) => ({
                  at: doc.date,
                  label: `Purchase ${doc.invoiceNumber}`,
                  detail: `${formatPaisa(doc.total)} · paid ${formatPaisa(doc.paidAmount)}`,
                  tone: "amber" as BadgeTone,
                })),
                ...paymentDocs.slice(0, 8).map((doc) => ({
                  at: doc.date,
                  label: `${doc.direction === "out" ? "Paid" : "Received"} · ${doc.method}`,
                  detail: formatPaisa(doc.amount),
                  tone: "brand" as BadgeTone,
                })),
              ]
                .sort((a, b) => b.at.getTime() - a.at.getTime())
                .slice(0, 12)
                .map((row, index) => (
                  <li key={index} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">{row.label}</p>
                      <p className="text-[8.5px] font-semibold text-ink-400">{formatDate(row.at)}</p>
                    </div>
                    <Badge tone={row.tone}>{row.detail}</Badge>
                  </li>
                ))}
            </ul>
          )}
        </SectionCard>
      </div>

      {isCustomer && (
        <div className="grid gap-4 lg:grid-cols-2">
          <SectionCard title="Purchase history" description="Recent sales to this customer.">
            {saleDocs.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No sales recorded for this customer yet.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {saleDocs.slice(0, 10).map((doc) => (
                  <li key={doc._id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">{doc.invoiceNumber}</p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {formatDate(doc.date)} · {doc.status}
                      </p>
                    </div>
                    <span className="text-[10.5px] font-extrabold text-ink-800 tabular">{formatPaisa(doc.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Orders & service contracts" description="Commitments linked to this customer.">
            {orderDocs.length === 0 && contractDocs.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No orders or recurring services yet.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {orderDocs.slice(0, 8).map((doc) => (
                  <li key={doc._id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">Order {doc.orderNumber}</p>
                      <p className="text-[8.5px] font-semibold text-ink-400">{doc.status.replace(/_/g, " ")} · {formatDate(doc.createdAt)}</p>
                    </div>
                    <span className="text-[10.5px] font-extrabold text-ink-800 tabular">{formatPaisa(doc.total)}</span>
                  </li>
                ))}
                {contractDocs.slice(0, 8).map((doc) => (
                  <li key={doc._id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">{doc.title}</p>
                      <p className="text-[8.5px] font-semibold text-ink-400">{doc.status} · next {formatDate(doc.nextBillingAt)}</p>
                    </div>
                    <span className="text-[10.5px] font-extrabold text-ink-800 tabular">{formatPaisa(doc.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  );
}
