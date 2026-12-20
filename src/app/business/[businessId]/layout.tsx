import { Suspense } from "react";
import { cookies } from "next/headers";
import { AdminShell } from "@/components/admin/AdminShell";
import type { NavItem } from "@/components/admin/AdminNav";
import { AdminLoading } from "@/components/admin/Loading";
import { collections } from "@/lib/collections";
import { isLocale, LOCALE_COOKIE, roleLabel, translate, type Locale } from "@/lib/i18n";
import { formatDualDate } from "@/lib/nepali-date";
import { hasModule, needsSetup } from "@/lib/modules";
import type { BusinessDoc, ModuleKey } from "@/lib/types";
import { requireBusinessAccess } from "@/server/auth";
import { setLocaleAction } from "@/server/actions/preferences";

function navFor(
  businessId: string,
  business: BusinessDoc,
  locale: Locale,
  simple: boolean,
): NavItem[] {
  const base = `/business/${businessId}`;
  const entries: { item: NavItem; module?: ModuleKey; advanced?: boolean }[] = [
    { item: { href: base, label: "Overview", icon: "home", exact: true } },
    { item: { href: `${base}/sales`, label: "Sales & invoices", icon: "receipt" }, module: "pos" },
    { item: { href: `${base}/bikri-bivaran`, label: "Bikri Bivaran", icon: "file" }, module: "pos", advanced: true },
    { item: { href: `${base}/purchases`, label: "Purchases", icon: "truck" }, module: "purchases" },
    { item: { href: `${base}/missing-bills`, label: "Missing bills", icon: "file" }, module: "purchases" },
    { item: { href: `${base}/kharid-bivaran`, label: "Kharid Bivaran", icon: "file" }, module: "purchases", advanced: true },
    { item: { href: `${base}/inventory`, label: "Inventory", icon: "box" }, module: "inventory" },
    { item: { href: `${base}/opening-stock`, label: "Opening stock", icon: "database" }, module: "inventory", advanced: true },
    { item: { href: `${base}/khata`, label: "Khata", icon: "users" }, module: "khata" },
    { item: { href: `${base}/network`, label: "Network", icon: "globe" }, module: "khata", advanced: true },
    { item: { href: `${base}/payments`, label: "Payments", icon: "wallet" }, module: "khata" },
    { item: { href: `${base}/advances`, label: "Advances", icon: "layers" }, module: "khata" },
    { item: { href: `${base}/returns`, label: "Returns & refunds", icon: "refresh" }, module: "khata" },
    { item: { href: `${base}/expenses`, label: "Expenses", icon: "calculator" }, module: "khata" },
    { item: { href: `${base}/staff`, label: "Staff & payroll", icon: "users" }, module: "khata", advanced: true },
    { item: { href: `${base}/accounts`, label: "Accounts", icon: "banknote" }, module: "khata", advanced: true },
    { item: { href: `${base}/orders`, label: "Orders", icon: "layers" }, module: "orders" },
    { item: { href: `${base}/quotations`, label: "Quotations", icon: "file" }, module: "orders" },
    { item: { href: `${base}/production`, label: "Production", icon: "layers" }, module: "manufacturing", advanced: true },
    { item: { href: `${base}/repairs`, label: "Repairs", icon: "wrench" }, module: "repairs", advanced: true },
    { item: { href: `${base}/services`, label: "Services", icon: "refresh" }, module: "services" },
    { item: { href: `${base}/projects`, label: "Projects", icon: "layers" }, module: "projects", advanced: true },
    { item: { href: `${base}/rentals`, label: "Rentals", icon: "calendar" }, module: "rentals", advanced: true },
    { item: { href: `${base}/reports`, label: "Reports", icon: "chart" }, module: "reports" },
    { item: { href: `${base}/analytics`, label: "Analytics", icon: "trend" }, module: "reports", advanced: true },
    { item: { href: `${base}/notifications`, label: "Notifications", icon: "bell" }, module: "reports" },
    { item: { href: `${base}/assistant`, label: "Assistant", icon: "sparkles" }, module: "reports" },
    { item: { href: `${base}/books`, label: "Books", icon: "book" }, module: "reports", advanced: true },
    { item: { href: `${base}/tax`, label: "Tax rules", icon: "shield" }, module: "reports", advanced: true },
    { item: { href: `${base}/compliance`, label: "Compliance", icon: "shield" }, module: "reports", advanced: true },
    { item: { href: `${base}/activity`, label: "Activity", icon: "clock" }, module: "reports", advanced: true },
    { item: { href: "/accountant", label: "Accountant portal", icon: "calculator" }, module: "reports", advanced: true },
    { item: { href: `${base}/assets`, label: "Assets & loans", icon: "building" }, module: "reports", advanced: true },
    { item: { href: `${base}/opening-balances`, label: "Opening balances", icon: "database" }, module: "reports", advanced: true },
    { item: { href: `${base}/branches`, label: "Branches", icon: "building" } },
    { item: { href: `${base}/team`, label: "Team", icon: "user-check" } },
    { item: { href: `${base}/jobs`, label: "Jobs", icon: "users" }, advanced: true },
    { item: { href: `${base}/website`, label: "Website", icon: "globe" }, advanced: true },
    { item: { href: `${base}/documents`, label: "Documents", icon: "file" }, advanced: true },
    { item: { href: `${base}/subscription`, label: "Subscription", icon: "wallet" } },
    { item: { href: `${base}/support`, label: "Support", icon: "mail" } },
    { item: { href: `${base}/settings`, label: "Settings", icon: "settings" } },
  ];

  const nav = entries
    .filter((entry) => !entry.module || hasModule(business, entry.module))
    .filter((entry) => !simple || !entry.advanced)
    .map((entry) => ({
      ...entry.item,
      label: translate(locale, entry.item.label),
    }));

  if (needsSetup(business)) {
    nav.splice(1, 0, {
      href: `${base}/setup`,
      label: translate(locale, "Setup"),
      icon: "sparkles",
    });
  }

  return nav;
}

export default function BusinessLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<AdminLoading label="Opening business workspace…" />}>
      <BusinessShell params={params}>{children}</BusinessShell>
    </Suspense>
  );
}

const announcementTone: Record<string, string> = {
  info: "border-sky-200 bg-sky-50 text-sky-800",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
  critical: "border-red-200 bg-red-50 text-red-700",
};

async function BusinessShell({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { user, business, membership } = await requireBusinessAccess(businessId);

  const cookieStore = await cookies();
  const rawLocale = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "en";
  const simple = membership.uiMode === "simple";
  const now = new Date();

  const { announcements, platformSettings } = await collections();
  const [announcementDocs, settings] = await Promise.all([
    announcements.find({ active: true }).sort({ createdAt: -1 }).limit(5).toArray(),
    platformSettings.findOne({ _id: "platform" }),
  ]);
  const visibleAnnouncements = announcementDocs.filter(
    (entry) =>
      (!entry.startsAt || entry.startsAt <= now) &&
      (!entry.endsAt || entry.endsAt >= now),
  );

  return (
    <AdminShell
      user={user}
      nav={navFor(businessId, business, locale, simple)}
      homeHref={`/business/${businessId}`}
      workspaceLabel={business.name}
      workspaceMeta={`${roleLabel(locale, membership.role)} · /${business.slug}`}
      backHref="/business"
      backLabel={translate(locale, "All businesses")}
      dateLabel={formatDualDate(now)}
      collapsible
      localeSwitcher={
        <form
          action={setLocaleAction}
          aria-label="Language"
          className="hidden items-center gap-0.5 rounded-full border border-line bg-white p-0.5 sm:flex"
        >
          {[
            ["en", "EN"],
            ["np", "नेपाली"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="submit"
              name="locale"
              value={value}
              className={`rounded-full px-2 py-1 text-[9px] font-extrabold ${
                locale === value
                  ? "bg-ink-950 text-white"
                  : "text-ink-500 hover:text-ink-900"
              }`}
            >
              {label}
            </button>
          ))}
        </form>
      }
    >
      <div className="space-y-4">
        {settings?.maintenanceMode && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11px] font-semibold leading-relaxed text-amber-800">
            Platform maintenance is in progress. Some actions may be temporarily unavailable.
          </div>
        )}
        {settings?.announcementBanner && (
          <div className="rounded-2xl border border-line bg-white px-4 py-3 text-[11px] font-semibold leading-relaxed text-ink-700">
            {settings.announcementBanner}
          </div>
        )}
        {visibleAnnouncements.map((entry) => (
          <div
            key={entry._id}
            className={`rounded-2xl border px-4 py-3 text-[11px] leading-relaxed ${announcementTone[entry.level] ?? announcementTone.info}`}
          >
            <p className="font-extrabold">{entry.title}</p>
            <p className="mt-0.5 whitespace-pre-line">{entry.body}</p>
          </div>
        ))}
        {children}
      </div>
    </AdminShell>
  );
}
