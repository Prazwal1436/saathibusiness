"use client";

import { useState, type ReactElement } from "react";
import { Icon } from "./Icons";

type TabId = "sell" | "stock" | "books" | "orders" | "reports";

const tabs: { id: TabId; label: string; icon: Parameters<typeof Icon>[0]["name"] }[] = [
  { id: "sell", label: "Sell", icon: "receipt" },
  { id: "stock", label: "Stock", icon: "box" },
  { id: "books", label: "Books", icon: "book" },
  { id: "orders", label: "Orders & services", icon: "layers" },
  { id: "reports", label: "Reports", icon: "chart" },
];

const content: Record<
  TabId,
  { eyebrow: string; title: string; body: string; bullets: string[]; note: string }
> = {
  sell: {
    eyebrow: "Sales & POS",
    title: "A checkout that keeps up with your counter.",
    body: "Scan, search, apply an approved discount and take cash, QR or khata credit. The bill, stock and ledger update together — once.",
    bullets: [
      "VAT, PAN and abbreviated invoices with server-issued numbering",
      "Print on 58 mm, 80 mm or A4 — or share as PDF",
      "Returns and refunds stay linked to the original invoice",
      "Designed around a sub-30-second ordinary checkout",
    ],
    note: "Payment status is tracked separately from invoice status. A credit sale never shows as paid.",
  },
  stock: {
    eyebrow: "Inventory",
    title: "Every movement, accounted for.",
    body: "One inventory ledger behind every sale, return, transfer and stock count. On-hand quantity is derived — never guessed.",
    bullets: [
      "SKUs, barcodes, units and pack conversions",
      "Batches and expiry for the goods that need them",
      "Branch transfers with dispatch and receipt",
      "Stock counts with an approval trail, not silent edits",
    ],
    note: "Low-stock and reorder alerts surface on the dashboard before you run out.",
  },
  books: {
    eyebrow: "Accounting",
    title: "Books that balance on their own.",
    body: "Every posted sale, purchase and payment writes a balanced double-entry journal. Simple mode hides the jargon, not the truth.",
    bullets: [
      "Cash, bank and QR clearing reconciled independently",
      "Customer and supplier khata with aging and allocations",
      "Fiscal periods with controlled close and amendments",
      "No floating-point money — amounts stored to the paisa",
    ],
    note: "Nothing is ever hard-deleted. Corrections use authorised reversals and notes.",
  },
  orders: {
    eyebrow: "Orders & services",
    title: "For work that isn't off the shelf.",
    body: "Quotes, job cards, deposits and monthly service billing live in one flow — without pretending an order is a sale.",
    bullets: [
      "Quotation versions, approvals and promised dates",
      "Production and repair jobs with material tracking",
      "Advances, milestones and partial payments",
      "Recurring contracts with duplicate-safe billing runs",
    ],
    note: "Order, invoice and payment stay separate records. Revenue appears only when it is earned.",
  },
  reports: {
    eyebrow: "Tax & reports",
    title: "Reports your accountant can trust.",
    body: "Generate purchase and sales registers, VAT worksheets and financial statements from posted documents — with a review step built in.",
    bullets: [
      "Kharid Bivaran and Bikri Bivaran purchase/sales books",
      "VAT worksheet, trial balance, P&L and balance sheet",
      "Rule versions and report snapshots for every period",
      "Accountant review queue before export or filing",
    ],
    note: "Saathi prepares reports for review. It never marks a return as filed or invents missing documents.",
  },
};

function SellPanel() {
  return (
    <div className="grid gap-2.5 sm:grid-cols-[1.15fr_1fr]">
      <div className="rounded-xl border border-line bg-white p-3">
        <div className="flex items-center gap-2 rounded-lg border border-line bg-sand-50 px-2.5 py-2 text-[10px] font-semibold text-ink-400">
          <Icon name="scan" size={13} />
          Scan barcode or search product…
          <span className="ml-auto rounded bg-white px-1.5 py-0.5 text-[8px] font-bold text-ink-400 ring-1 ring-line">F2</span>
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          {[
            { name: "Basmati Rice 5kg", price: "Rs 1,450", tag: "Rice" },
            { name: "Amul Butter 100g", price: "Rs 118", tag: "Dairy" },
            { name: "Sunflower Oil 1L", price: "Rs 285", tag: "Grocery" },
            { name: "Wai Wai 10-pack", price: "Rs 190", tag: "Snacks" },
          ].map((product) => (
            <div key={product.name} className="rounded-lg border border-line bg-white p-2 transition-colors hover:border-brand-300 hover:bg-brand-50/40">
              <div className="mb-1.5 flex h-8 items-center justify-center rounded-md bg-sand-100 text-ink-300">
                <Icon name="box" size={16} />
              </div>
              <p className="truncate text-[8.5px] font-bold text-ink-900">{product.name}</p>
              <div className="mt-0.5 flex items-center justify-between">
                <span className="text-[8px] font-extrabold text-brand-700">{product.price}</span>
                <span className="text-[6.5px] font-semibold text-ink-300">{product.tag}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col rounded-xl border border-line bg-white p-3">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-extrabold text-ink-900">Current bill</p>
          <span className="rounded-full bg-sand-100 px-2 py-0.5 text-[7px] font-bold text-ink-500">Walk-in</span>
        </div>
        <div className="mt-2 flex-1 space-y-1.5 border-y border-dashed border-line py-2">
          {[
            { name: "Basmati Rice 5kg", qty: "1 × 1,450", total: "1,450.00" },
            { name: "Amul Butter 100g", qty: "2 × 118", total: "236.00" },
            { name: "Sunflower Oil 1L", qty: "1 × 285", total: "285.00" },
          ].map((line) => (
            <div key={line.name} className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[8px] font-bold text-ink-800">{line.name}</p>
                <p className="text-[6.5px] text-ink-400">{line.qty}</p>
              </div>
              <p className="text-[8px] font-bold text-ink-800 tabular">{line.total}</p>
            </div>
          ))}
        </div>
        <div className="mt-2 space-y-1 text-[8px]">
          <div className="flex justify-between text-ink-500">
            <span>Subtotal</span>
            <span className="tabular">1,971.00</span>
          </div>
          <div className="flex justify-between text-ink-500">
            <span>VAT 13%</span>
            <span className="tabular">256.23</span>
          </div>
          <div className="flex justify-between border-t border-line pt-1.5 text-[11px] font-extrabold text-ink-950">
            <span>Total</span>
            <span className="tabular">Rs 2,227.23</span>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {[
            { label: "Cash", icon: "banknote" as const, active: true },
            { label: "QR", icon: "qr" as const },
            { label: "Khata", icon: "book" as const },
          ].map((method) => (
            <div
              key={method.label}
              className={`flex flex-col items-center gap-1 rounded-md border py-1.5 text-[7px] font-bold ${
                method.active
                  ? "border-brand-500 bg-brand-50 text-brand-700"
                  : "border-line bg-white text-ink-400"
              }`}
            >
              <Icon name={method.icon} size={11} />
              {method.label}
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex items-center justify-center gap-1.5 rounded-md bg-ink-950 py-2 text-[8.5px] font-bold text-white">
          <Icon name="printer" size={11} />
          Complete sale &amp; print
        </div>
      </div>
    </div>
  );
}

function StockPanel() {
  return (
    <div className="rounded-xl border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-3">
        <div>
          <p className="text-[10px] font-extrabold text-ink-900">Stock on hand</p>
          <p className="text-[7.5px] text-ink-400">Main branch · 612 SKUs · valued at weighted average</p>
        </div>
        <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-[7.5px] font-extrabold text-amber-700">
          <Icon name="alert" size={9} /> 6 low stock
        </span>
      </div>
      <div className="grid grid-cols-[1.6fr_0.8fr_0.8fr_0.7fr] gap-2 border-b border-line bg-sand-50 px-3.5 py-2 text-[6.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
        <span>Product</span>
        <span>On hand</span>
        <span>Cost</span>
        <span>Status</span>
      </div>
      <div className="divide-y divide-line/70">
        {[
          { name: "Basmati Rice 5kg", sku: "SKU-0142 · Rice", qty: "2", cost: "1,180", status: "Low", tone: "bg-red-50 text-red-600" },
          { name: "Amul Butter 100g", sku: "SKU-0087 · Dairy", qty: "4", cost: "92", status: "Low", tone: "bg-amber-50 text-amber-700" },
          { name: "Sunflower Oil 1L", sku: "SKU-0219 · Grocery", qty: "38", cost: "242", status: "OK", tone: "bg-brand-50 text-brand-700" },
          { name: "Wai Wai 10-pack", sku: "SKU-0031 · Snacks", qty: "64", cost: "168", status: "OK", tone: "bg-brand-50 text-brand-700" },
          { name: "Tata Salt 1kg", sku: "SKU-0064 · Grocery", qty: "112", cost: "22", status: "OK", tone: "bg-brand-50 text-brand-700" },
        ].map((row) => (
          <div key={row.sku} className="grid grid-cols-[1.6fr_0.8fr_0.8fr_0.7fr] items-center gap-2 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-[8.5px] font-bold text-ink-900">{row.name}</p>
              <p className="truncate text-[6.5px] text-ink-400">{row.sku}</p>
            </div>
            <span className="text-[8.5px] font-extrabold text-ink-800 tabular">{row.qty}</span>
            <span className="text-[8px] font-semibold text-ink-500 tabular">Rs {row.cost}</span>
            <span className={`w-fit rounded-full px-1.5 py-0.5 text-[6.5px] font-extrabold ${row.tone}`}>{row.status}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-line bg-sand-50 px-3.5 py-2">
        <p className="flex items-center gap-1 text-[7.5px] font-semibold text-ink-500">
          <Icon name="refresh" size={9} /> Last movement: sale #0142 · 10:42 AM
        </p>
        <span className="text-[7px] font-bold text-brand-700">Movement ledger →</span>
      </div>
    </div>
  );
}

function BooksPanel() {
  return (
    <div className="space-y-2.5">
      <div className="rounded-xl border border-line bg-white p-3.5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[7px] font-extrabold uppercase tracking-[0.12em] text-ink-400">Journal entry</p>
            <p className="mt-0.5 text-[10px] font-extrabold text-ink-950">Sale · Invoice SB-2083/0142</p>
          </div>
          <span className="flex items-center gap-1 rounded-full bg-brand-50 px-2 py-1 text-[7px] font-extrabold text-brand-700">
            <Icon name="check-circle" size={9} /> Balanced
          </span>
        </div>
        <div className="mt-2.5 grid grid-cols-[1.4fr_0.7fr_0.7fr] gap-2 border-b border-line pb-1.5 text-[6.5px] font-extrabold uppercase tracking-[0.08em] text-ink-400">
          <span>Account</span>
          <span className="text-right">Debit</span>
          <span className="text-right">Credit</span>
        </div>
        {[
          { account: "Cash on hand", debit: "2,227.23", credit: "—" },
          { account: "Sales revenue", debit: "—", credit: "1,971.00" },
          { account: "Output VAT payable", debit: "—", credit: "256.23" },
          { account: "Cost of goods sold", debit: "1,604.00", credit: "—" },
          { account: "Inventory", debit: "—", credit: "1,604.00" },
        ].map((line) => (
          <div key={line.account} className="grid grid-cols-[1.4fr_0.7fr_0.7fr] gap-2 border-b border-line/50 py-1.5 text-[8px]">
            <span className="font-semibold text-ink-700">{line.account}</span>
            <span className={`text-right tabular ${line.debit === "—" ? "text-ink-300" : "font-bold text-ink-900"}`}>{line.debit}</span>
            <span className={`text-right tabular ${line.credit === "—" ? "text-ink-300" : "font-bold text-ink-900"}`}>{line.credit}</span>
          </div>
        ))}
        <div className="grid grid-cols-[1.4fr_0.7fr_0.7fr] gap-2 pt-1.5 text-[8px] font-extrabold text-ink-950">
          <span>Total</span>
          <span className="text-right tabular">3,831.23</span>
          <span className="text-right tabular">3,831.23</span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-line bg-white p-3">
          <p className="text-[7px] font-extrabold uppercase tracking-[0.1em] text-ink-400">Cash drawer</p>
          <p className="mt-1 text-[13px] font-extrabold text-ink-950 tabular">Rs 18,420</p>
          <p className="mt-0.5 flex items-center gap-1 text-[7px] font-bold text-brand-600">
            <Icon name="check" size={8} /> Matches expected
          </p>
        </div>
        <div className="rounded-xl border border-line bg-white p-3">
          <p className="text-[7px] font-extrabold uppercase tracking-[0.1em] text-ink-400">QR clearing</p>
          <p className="mt-1 text-[13px] font-extrabold text-ink-950 tabular">Rs 42,980</p>
          <p className="mt-0.5 text-[7px] font-semibold text-ink-400">Settlement: tomorrow</p>
        </div>
      </div>
    </div>
  );
}

function OrdersPanel() {
  const orders = [
    { title: "Furniture order · Sharma", detail: "Advance Rs 15,000 received", amount: "Rs 56,500", status: "In production", tone: "bg-sky-50 text-sky-700", progress: 58 },
    { title: "Tailor · Menuka", detail: "Fitting on Friday", amount: "Rs 4,800", status: "Ready", tone: "bg-brand-50 text-brand-700", progress: 100 },
    { title: "AC repair · Hotel Mechi", detail: "Diagnosis approved", amount: "Rs 2,400", status: "Awaiting part", tone: "bg-amber-50 text-amber-700", progress: 35 },
    { title: "Monthly cleaning · Sunrise", detail: "Dec invoice · Rs 2,000 paid", amount: "Rs 5,000", status: "Recurring", tone: "bg-violet-50 text-violet-700", progress: 72 },
  ];
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white px-3.5 py-2.5">
        <p className="text-[10px] font-extrabold text-ink-900">Order board</p>
        <div className="flex gap-1.5">
          {["Today", "This week", "All"].map((range, index) => (
            <span
              key={range}
              className={`rounded-full px-2 py-0.5 text-[7px] font-bold ${
                index === 0 ? "bg-ink-950 text-white" : "bg-sand-100 text-ink-500"
              }`}
            >
              {range}
            </span>
          ))}
        </div>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {orders.map((order) => (
          <div key={order.title} className="rounded-xl border border-line bg-white p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[8.5px] font-extrabold text-ink-900">{order.title}</p>
              <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[6.5px] font-extrabold ${order.tone}`}>{order.status}</span>
            </div>
            <p className="mt-0.5 text-[7px] text-ink-400">{order.detail}</p>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[9px] font-extrabold text-ink-950 tabular">{order.amount}</span>
              <span className="text-[6.5px] font-semibold text-ink-400">{order.progress}%</span>
            </div>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-sand-200">
              <div className="h-full rounded-full bg-brand-500" style={{ width: `${order.progress}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-dashed border-brand-300 bg-brand-50/60 px-3 py-2.5">
        <Icon name="layers" size={14} className="shrink-0 text-brand-700" />
        <p className="text-[7.5px] font-semibold text-brand-800">
          Order ≠ invoice ≠ payment. Each keeps its own status, linked to the same customer and books.
        </p>
      </div>
    </div>
  );
}

function ReportsPanel() {
  return (
    <div className="grid gap-2.5 sm:grid-cols-[1fr_1fr]">
      <div className="rounded-xl border border-line bg-white">
        <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
          <p className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-ink-400">VAT summary · Mangsir</p>
          <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[6.5px] font-extrabold text-brand-700">Draft</span>
        </div>
        <div className="space-y-2 p-3">
          {[
            { label: "Taxable sales", value: "Rs 12,40,000" },
            { label: "Output VAT", value: "Rs 1,61,200" },
            { label: "Eligible input VAT", value: "Rs 84,300" },
            { label: "Net VAT payable", value: "Rs 76,900", strong: true },
          ].map((row) => (
            <div key={row.label} className={`flex items-center justify-between text-[8px] ${row.strong ? "border-t border-line pt-2" : ""}`}>
              <span className={row.strong ? "font-extrabold text-ink-950" : "font-semibold text-ink-500"}>{row.label}</span>
              <span className={`tabular ${row.strong ? "text-[11px] font-extrabold text-brand-700" : "font-bold text-ink-900"}`}>{row.value}</span>
            </div>
          ))}
        </div>
        <div className="border-t border-line px-3 py-2">
          <p className="flex items-center gap-1.5 text-[7px] font-semibold text-amber-700">
            <Icon name="alert" size={9} /> 2 purchase bills need evidence before filing.
          </p>
        </div>
      </div>
      <div className="rounded-xl border border-line bg-white">
        <div className="border-b border-line px-3 py-2.5">
          <p className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-ink-400">Reports</p>
        </div>
        <div className="divide-y divide-line/70">
          {[
            { name: "Bikri Bivaran", meta: "Sales book · 412 rows", status: "Ready" },
            { name: "Kharid Bivaran", meta: "Purchase book · 88 rows", status: "Review" },
            { name: "Trial balance", meta: "Balanced · 31 accounts", status: "Ready" },
            { name: "Profit & loss", meta: "Mangsir 2083", status: "Ready" },
          ].map((report) => (
            <div key={report.name} className="flex items-center gap-2 px-3 py-2.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-sand-100 text-ink-500">
                <Icon name="file" size={11} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[8px] font-bold text-ink-900">{report.name}</p>
                <p className="text-[6.5px] text-ink-400">{report.meta}</p>
              </div>
              <span className={`rounded-full px-1.5 py-0.5 text-[6.5px] font-extrabold ${report.status === "Ready" ? "bg-brand-50 text-brand-700" : "bg-amber-50 text-amber-700"}`}>
                {report.status}
              </span>
            </div>
          ))}
        </div>
        <div className="border-t border-line px-3 py-2">
          <p className="text-[6.5px] font-semibold leading-relaxed text-ink-400">
            Snapshot includes rule version and source document IDs.
          </p>
        </div>
      </div>
    </div>
  );
}

const panels: Record<TabId, () => ReactElement> = {
  sell: SellPanel,
  stock: StockPanel,
  books: BooksPanel,
  orders: OrdersPanel,
  reports: ReportsPanel,
};

export function ProductTour() {
  const [active, setActive] = useState<TabId>("sell");
  const current = content[active];
  const Panel = panels[active];

  return (
    <div>
      <div className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {tabs.map((tab) => {
          const isActive = tab.id === active;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActive(tab.id)}
              aria-pressed={isActive}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2.5 text-[13px] font-bold transition-all ${
                isActive
                  ? "border-ink-950 bg-ink-950 text-white shadow-soft"
                  : "border-line bg-white text-ink-600 hover:border-ink-300 hover:text-ink-950"
              }`}
            >
              <Icon name={tab.icon} size={15} />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="mt-8 grid items-center gap-10 lg:mt-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14">
        <div key={`copy-${active}`} className="animate-[panel-in_0.45s_cubic-bezier(0.22,1,0.36,1)]">
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            {current.eyebrow}
          </p>
          <h3 className="mt-4 text-[1.75rem] font-bold leading-[1.1] tracking-[-0.03em] text-ink-950 sm:text-[2.1rem]">
            {current.title}
          </h3>
          <p className="mt-4 text-[15px] leading-relaxed text-muted">{current.body}</p>
          <ul className="mt-6 space-y-3">
            {current.bullets.map((bullet) => (
              <li key={bullet} className="flex items-start gap-3 text-[13.5px] font-semibold leading-snug text-ink-800">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                  <Icon name="check" size={12} />
                </span>
                {bullet}
              </li>
            ))}
          </ul>
          <p className="mt-6 border-l-2 border-gold-400 pl-3 text-[11.5px] font-semibold leading-relaxed text-ink-400">
            {current.note}
          </p>
        </div>

        <div className="relative">
          <div
            aria-hidden="true"
            className="absolute -inset-6 -z-10 rounded-[32px] bg-[radial-gradient(65%_65%_at_60%_35%,rgba(58,186,134,0.18),transparent)] blur-xl"
          />
          <div className="rounded-[22px] border border-line bg-sand-100/80 p-2 shadow-card sm:p-3">
            <div className="mb-2 flex items-center justify-between px-1.5">
              <div className="flex gap-1.5" aria-hidden="true">
                <span className="h-1.5 w-1.5 rounded-full bg-sand-300" />
                <span className="h-1.5 w-1.5 rounded-full bg-sand-300" />
                <span className="h-1.5 w-1.5 rounded-full bg-sand-300" />
              </div>
              <span className="rounded-full bg-white px-2 py-0.5 text-[7px] font-bold text-ink-400 ring-1 ring-line">
                Sita Store · Live demo
              </span>
            </div>
            <div key={`panel-${active}`} className="animate-[panel-in_0.45s_cubic-bezier(0.22,1,0.36,1)]">
              <Panel />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
