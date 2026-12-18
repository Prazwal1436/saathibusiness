import { Suspense } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/Icons";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard, statusBadge } from "@/components/admin/Ui";
import { formatDate, formatNpr, titleCase } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { needsSetup } from "@/lib/modules";
import { requireBusinessAccess } from "@/server/auth";
import { getDashboard } from "@/server/operations";
import { getBusinessSubscription } from "@/server/tenancy";

export default function BusinessOverviewPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BusinessOverview params={params} />
    </Suspense>
  );
}

async function BusinessOverview({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { business, membership } = await requireBusinessAccess(businessId);
  const [{ subscription, plan }, dashboard] = await Promise.all([
    getBusinessSubscription(businessId),
    getDashboard(businessId),
  ]);

  const quickActions: { href: string; title: string; body: string; icon: IconName }[] = [
    { href: `/business/${businessId}/sales`, title: "New sale / invoice", body: "POS billing, cash, QR or khata.", icon: "receipt" },
    { href: `/business/${businessId}/purchases`, title: "Record a purchase", body: "Receive stock and track supplier bills.", icon: "cart" },
    { href: `/business/${businessId}/orders`, title: "Create an order", body: "Quote, advance, produce and fulfill.", icon: "book" },
    { href: `/business/${businessId}/inventory`, title: "Products & stock", body: "Catalogue, pricing and adjustments.", icon: "box" },
    { href: `/business/${businessId}/parties`, title: "Customer / supplier", body: "Contacts and khata balances.", icon: "users" },
    { href: `/business/${businessId}/payments`, title: "Collect or pay", body: "Settle invoices and record expenses.", icon: "wallet" },
    { href: `/business/${businessId}/reports`, title: "Open reports", body: "Registers, VAT worksheet and stock.", icon: "chart" },
    { href: `/business/${businessId}/finance`, title: "Review the books", body: "Journals, trial balance and P&L.", icon: "calculator" },
  ];

  return (
    <div className="space-y-5">
      {business.status === "suspended" && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11.5px] font-semibold text-amber-800">
          <Icon name="alert" size={15} className="mt-0.5 shrink-0" />
          This business is suspended. Operations are paused until an owner reactivates it in Settings.
        </div>
      )}

      {needsSetup(business) && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3">
          <div className="flex items-start gap-2.5 text-[11.5px] font-semibold leading-relaxed text-brand-800">
            <Icon name="sparkles" size={15} className="mt-0.5 shrink-0" />
            <span>
              Finish setup for {business.name}: pick your modules, fiscal year and invoice details.
            </span>
          </div>
          <Link
            href={`/business/${businessId}/setup`}
            className="rounded-lg bg-brand-600 px-3 py-1.5 text-[10.5px] font-extrabold text-white hover:bg-brand-700"
          >
            Open setup
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Business operating system
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            {business.name}
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            {business.address || "No address yet"} · opened {formatDate(business.createdAt)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {statusBadge(business.status)}
          <Badge tone={membership.role === "owner" ? "brand" : membership.role === "admin" ? "sky" : "neutral"}>
            Your role: {titleCase(membership.role)}
          </Badge>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Today's sales" value={formatPaisa(dashboard.todaySales)} hint={`${dashboard.todayCount} invoice${dashboard.todayCount === 1 ? "" : "s"}`} icon="receipt" />
        <StatCard label="This month" value={formatPaisa(dashboard.monthSales)} hint={`${dashboard.monthCount} invoice${dashboard.monthCount === 1 ? "" : "s"}`} icon="trend" tone="sky" />
        <StatCard label="Receivable" value={formatPaisa(dashboard.receivables)} hint="Owed by customers" icon="wallet" tone="gold" />
        <StatCard label="Payable" value={formatPaisa(dashboard.payables)} hint="Owed to suppliers" icon="cart" tone="violet" />
        <StatCard label="Cash in hand" value={formatPaisa(dashboard.cashBalance)} hint="Ledger account 1000" icon="banknote" />
        <StatCard label="Bank / QR" value={formatPaisa(dashboard.bankBalance)} hint="Ledger account 1010" icon="card" tone="sky" />
        <StatCard label="Open orders" value={dashboard.openOrders} hint="Not yet closed" icon="book" tone="gold" />
        <StatCard label="Service bills due" hint="Pending billing occurrences" value={dashboard.pendingOccurrences} icon="calendar" tone="violet" />
        <StatCard label="Purchases" value={formatPaisa(dashboard.monthPurchases)} hint="This month" icon="truck" tone="gold" />
        <StatCard label="Expenses" value={formatPaisa(dashboard.monthExpenses)} hint="This month" icon="calculator" tone="violet" />
        <StatCard label="Profit" value={formatPaisa(dashboard.monthProfit)} hint="Income − COGS − expenses" icon="trend" tone="brand" />
        <StatCard label="Inventory value" value={formatPaisa(dashboard.inventoryValue)} hint="At weighted-average cost" icon="box" tone="sky" />
        <StatCard label="Overdue 30d+" value={formatPaisa(dashboard.overdueReceivable)} hint="Old unpaid invoices" icon="alert" tone="violet" />
        <StatCard label="Digital wallets" value={formatPaisa(dashboard.walletBalance)} hint="Ledger account 1020" icon="card" tone="sky" />
        <StatCard label="In progress" value={dashboard.ordersInProgress} hint={`${dashboard.overdueOrderCount} order${dashboard.overdueOrderCount === 1 ? "" : "s"} overdue`} icon="clock" tone="gold" />
      </div>

      <SectionCard title="Do something" description="Every action is scoped to this business only.">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {quickActions.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group flex items-start gap-3 rounded-xl border border-line bg-sand-50 p-3.5 transition-colors hover:border-brand-200 hover:bg-white"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 ring-1 ring-line group-hover:bg-brand-600 group-hover:text-white group-hover:ring-brand-600">
                <Icon name={item.icon} size={14} />
              </span>
              <span>
                <span className="block text-[11.5px] font-bold text-ink-900">{item.title}</span>
                <span className="mt-0.5 block text-[9.5px] leading-relaxed text-ink-400">{item.body}</span>
              </span>
            </Link>
          ))}
        </div>
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-3">
        <SectionCard title="Recent invoices" description="Latest posted sales." action={<Link href={`/business/${businessId}/sales`} className="text-[10.5px] font-extrabold text-brand-700">View all</Link>}>
          {dashboard.recentSales.length === 0 ? (
            <EmptyState icon="receipt" title="No sales yet" body="Issue your first invoice from Sales & POS." />
          ) : (
            <ul className="divide-y divide-line/70">
              {dashboard.recentSales.map((sale) => (
                <li key={sale._id} className="flex items-center gap-2.5 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <Link href={`/business/${businessId}/sales/${sale._id}`} className="block truncate text-[11.5px] font-bold text-ink-900 hover:text-brand-700">
                      {sale.invoiceNumber}
                    </Link>
                    <p className="truncate text-[9.5px] text-ink-400">{sale.customerName} · {formatDate(sale.date)}</p>
                  </div>
                  <span className="text-[10.5px] font-extrabold text-ink-800 tabular">{formatPaisa(sale.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Low stock" description="At or below reorder level." action={<Link href={`/business/${businessId}/inventory`} className="text-[10.5px] font-extrabold text-brand-700">Inventory</Link>}>
          {dashboard.lowStock.length === 0 ? (
            <EmptyState icon="box" title="Stock looks fine" body="No product is at its reorder level." />
          ) : (
            <ul className="divide-y divide-line/70">
              {dashboard.lowStock.map((product) => (
                <li key={product._id} className="flex items-center gap-2.5 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-bold text-ink-900">{product.name}</p>
                    <p className="text-[9.5px] text-ink-400">{product.sku} · reorder at {product.reorderLevel}</p>
                  </div>
                  <Badge tone={product.stockQty <= 0 ? "red" : "amber"}>{product.stockQty} {product.unit}</Badge>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Upcoming service billing" description="Active recurring contracts." action={<Link href={`/business/${businessId}/services`} className="text-[10.5px] font-extrabold text-brand-700">Services</Link>}>
          {dashboard.upcomingContracts.length === 0 ? (
            <EmptyState icon="calendar" title="No recurring services" body="Create a service contract to bill monthly maintenance, tuition or rent." />
          ) : (
            <ul className="divide-y divide-line/70">
              {dashboard.upcomingContracts.map((contract) => (
                <li key={contract._id} className="flex items-center gap-2.5 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-bold text-ink-900">{contract.title}</p>
                    <p className="truncate text-[9.5px] text-ink-400">{contract.customerName} · next {formatDate(contract.nextBillingAt)}</p>
                  </div>
                  <span className="text-[10.5px] font-extrabold text-ink-800 tabular">{formatPaisa(contract.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
        <SectionCard title="Upcoming deliveries" description="Open orders with a due date." action={<Link href={`/business/${businessId}/orders`} className="text-[10.5px] font-extrabold text-brand-700">Orders</Link>}>
          {dashboard.upcomingDeliveries.length === 0 ? (
            <EmptyState icon="truck" title="No deliveries scheduled" body="Give an order a due date and it appears here." />
          ) : (
            <ul className="divide-y divide-line/70">
              {dashboard.upcomingDeliveries.map((order) => (
                <li key={order._id} className="flex items-center gap-2.5 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <Link href={`/business/${businessId}/orders/${order._id}`} className="block truncate text-[11.5px] font-bold text-ink-900 hover:text-brand-700">
                      {order.orderNumber} · {order.customerName}
                    </Link>
                    <p className="text-[9.5px] text-ink-400">Due {formatDate(order.dueDate)}</p>
                  </div>
                  <span className="text-[10.5px] font-extrabold text-ink-800 tabular">{formatPaisa(order.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
          <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
            <Icon name="qr" size={12} /> Fonepay
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-ink-500">
            Not connected. QR and wallet receipts are recorded through the bank/QR
            clearing account until a merchant integration is enabled.
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
          <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
            <Icon name="calendar" size={12} /> Compliance calendar
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-ink-500">
            No filing deadlines are configured yet. The VAT worksheet, sales
            register and trial balance are always available under{" "}
            <Link href={`/business/${businessId}/reports`} className="font-bold text-brand-700">Reports</Link>.
          </p>
        </div>
      </div>

      <SectionCard title="Plan & access" description="Your membership is resolved on the server for every request.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Plan", plan?.name ?? "None", plan ? `${formatNpr(plan.priceNpr)}/${plan.interval === "monthly" ? "mo" : "yr"}` : "Ask your Saathi admin"],
            ["Subscription", subscription ? titleCase(subscription.status) : "Unassigned", subscription?.renewsAt ? `Renews ${formatDate(subscription.renewsAt)}` : "No renewal date"],
            ["Your role", titleCase(membership.role), `Joined ${formatDate(membership.createdAt)}`],
            ["Data scope", "This tenant only", business._id],
          ].map(([label, value, hint]) => (
            <div key={label} className="rounded-xl border border-line bg-sand-50 p-3">
              <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-ink-400">{label}</p>
              <p className="mt-1 truncate text-[12.5px] font-extrabold text-ink-900">{value}</p>
              <p className="mt-0.5 truncate text-[9px] font-semibold text-ink-400">{hint}</p>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
