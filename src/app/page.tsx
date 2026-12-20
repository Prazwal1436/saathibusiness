import type { ReactNode } from "react";
import { DashboardMock } from "@/components/DashboardMock";
import { Icon, LogoMark, type IconName } from "@/components/Icons";
import { Navbar } from "@/components/Navbar";
import { ProductTour } from "@/components/ProductTour";
import { Reveal } from "@/components/Reveal";

const corePills: { icon: IconName; label: string }[] = [
  { icon: "receipt", label: "POS & billing" },
  { icon: "box", label: "Inventory ledger" },
  { icon: "truck", label: "Purchases & suppliers" },
  { icon: "book", label: "Khata & aging" },
  { icon: "banknote", label: "Cash & bank" },
  { icon: "qr", label: "Fonepay-ready QR" },
  { icon: "calculator", label: "Double-entry books" },
  { icon: "chart", label: "VAT & IRD reports" },
  { icon: "layers", label: "Orders & services" },
  { icon: "user-check", label: "Accountant portal" },
  { icon: "building", label: "Multi-branch" },
];

const industries: { icon: IconName; title: string; body: string }[] = [
  { icon: "store", title: "Kirana & retail", body: "Fast counter billing, barcodes, batches and daily cash close." },
  { icon: "truck", title: "Wholesale", body: "Credit limits, bulk pricing and supplier-to-customer traceability." },
  { icon: "scissors", title: "Tailors", body: "Measurements, fabric, fitting dates, advances and final balance." },
  { icon: "wrench", title: "Repair shops", body: "Device intake, diagnosis approval, job status and collection." },
  { icon: "laptop", title: "Agencies", body: "One-off projects plus monthly maintenance contracts, billed cleanly." },
  { icon: "graduation", title: "Tuition & classes", body: "Monthly fees, student-linked payers and collection reminders." },
  { icon: "utensils", title: "Restaurants", body: "Quick tickets, daily close and purchases without messy books." },
  { icon: "calendar", title: "Rentals", body: "Bookings, deposits, returns and damage review on one timeline." },
];

const faqs = [
  {
    q: "How do I get my business online?",
    a: "Create your account at /register with email, Google or Apple. Your business workspace opens instantly on a 7-day free trial with your own isolated data, team and subscription. When the trial ends, keep it by picking a paid plan. Sign in at /login to manage it from anywhere.",
  },
  {
    q: "Do I need to understand accounting to use it?",
    a: "No. The everyday screens use plain language — bill, stock, khata, cash. Simple mode hides the accounting jargon, while the ledger and tax review stay available for your accountant. Every posted transaction still creates a proper balanced journal underneath.",
  },
  {
    q: "Can I bring my existing stock and khata balance?",
    a: "Yes. You can import products, opening stock, receivables, payables, cash and bank balances from a spreadsheet with a preview and validation step. If some old purchases have missing or underbilled invoices, Saathi records them as legacy cases with their evidence and uncertainty visible. It does not invent purchases or supplier details to make the numbers look neat.",
  },
  {
    q: "Does it work with Fonepay QR payments?",
    a: "Saathi is designed for dynamic QR payments through each business's own approved merchant account, with funds settling directly to that business's bank. Live integration depends on official Fonepay and bank approvals, so the product uses a mock adapter until those are confirmed. Saathi never holds your money.",
  },
  {
    q: "Will it prepare VAT and IRD reports?",
    a: "The plan includes Kharid Bivaran (purchase book), Bikri Bivaran (sales book), VAT worksheets, trial balance, profit and loss, balance sheet and stock reports. Reports are generated from posted documents for accountant review and export. Saathi does not mark a return as filed automatically, and final formats must be verified against current IRD requirements.",
  },
  {
    q: "What happens if the internet goes down?",
    a: "The first release is online-first. You can keep a draft cart locally, but it will not issue invoice numbers or confirm a QR payment without a verified server response. That avoids duplicate bills and false “paid” statuses. Controlled offline support may come later, after official billing and sync requirements are clear.",
  },
  {
    q: "Is my data separate from other businesses?",
    a: "Every business-owned record is scoped to your tenant, and permissions are checked on the server for every operation. Access is role-based, opened by invitation, and audited. Accountants see only the businesses that invite them. Backups are encrypted, and posted financial records are never silently edited or hard-deleted.",
  },
  {
    q: "Does it support Nepali and Bikram Sambat dates?",
    a: "Yes. The interface is designed for Nepali and English, with NPR formatting, BS and AD dates shown together, and all timestamps stored in Asia/Kathmandu. Fiscal periods and report dates follow the business's own tax calendar.",
  },
  {
    q: "Is it only for shops?",
    a: "No. The same core supports retail, wholesale, custom orders, production, repairs, recurring services, projects and rentals. You enable the capabilities your business needs; unused screens stay out of the way, while customers, catalogue, tax, payments and books stay shared.",
  },
  {
    q: "How much will it cost?",
    a: "Saathi is sold on subscription plans managed by our platform team. When you request a business, you can tell us which plan interests you; the assigned plan, its user and branch limits, and its renewal date are shown in your workspace under Subscription. No per-invoice charges.",
  },
];

function SectionHeading({
  eyebrow,
  title,
  body,
  align = "left",
  light = false,
}: {
  eyebrow: string;
  title: ReactNode;
  body?: string;
  align?: "left" | "center";
  light?: boolean;
}) {
  return (
    <div className={align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      <p className={`eyebrow ${light ? "!text-brand-300" : ""}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${light ? "bg-brand-300" : "bg-brand-500"}`} />
        {eyebrow}
      </p>
      <h2 className={`h2 mt-4 ${light ? "text-white" : "text-ink-950"}`}>{title}</h2>
      {body && (
        <p className={`lede mt-5 ${light ? "!text-white/60" : ""} ${align === "center" ? "mx-auto" : ""}`}>
          {body}
        </p>
      )}
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  body,
  className = "",
  children,
}: {
  icon: IconName;
  title: string;
  body: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <article className={`card group flex flex-col overflow-hidden p-6 transition-all duration-300 hover:-translate-y-1 hover:border-brand-200 hover:shadow-lift sm:p-7 ${className}`}>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-600 group-hover:text-white">
          <Icon name={icon} size={19} />
        </span>
        <h3 className="text-[17px] font-bold tracking-[-0.02em] text-ink-950">{title}</h3>
      </div>
      <p className="mt-3 text-[13.5px] leading-relaxed text-muted">{body}</p>
      {children && <div className="mt-5 flex-1">{children}</div>}
    </article>
  );
}

export default function Home() {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-ink-950 focus:px-5 focus:py-3 focus:text-sm focus:font-bold focus:text-white"
      >
        Skip to content
      </a>

      <Navbar />

      <main id="main">
        {/* ── Hero ─────────────────────────────────────────────── */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(75%_60%_at_50%_0%,rgba(213,243,226,0.85),transparent_70%)]"
          />
          <div
            aria-hidden="true"
            className="dot-grid pointer-events-none absolute -right-24 top-24 -z-10 h-[420px] w-[420px] rounded-full opacity-40 [mask-image:radial-gradient(circle,black,transparent_70%)]"
          />

          <div className="shell grid items-center gap-14 pb-20 pt-10 lg:grid-cols-[1.02fr_1fr] lg:gap-10 lg:pb-28 lg:pt-16">
            <div className="max-w-xl">
              <Reveal>
                <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-line bg-white/80 py-1.5 pl-2 pr-3.5 shadow-soft backdrop-blur">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-brand-800">
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-400 opacity-75" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-brand-600" />
                    </span>
                    Nepal-first
                  </span>
                  <span className="text-[11.5px] font-semibold text-ink-500">
                    Business operating system
                  </span>
                </div>
              </Reveal>

              <Reveal delay={60}>
                <h1 className="mt-6 text-[clamp(2.5rem,7vw,4.9rem)] font-extrabold leading-[0.98] tracking-[-0.05em] text-ink-950">
                  Enter once.
                  <br />
                  Run{" "}
                  <span className="relative inline-block text-brand-700">
                    everything
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 260 18"
                      className="absolute -bottom-2 left-0 h-3 w-full text-gold-400"
                      preserveAspectRatio="none"
                    >
                      <path
                        d="M3 13C46 5 108 3 257 8"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                  .
                </h1>
              </Reveal>

              <Reveal delay={120}>
                <p className="lede mt-7 max-w-[29rem] text-[16.5px]">
                  Billing, stock, khata, payments and tax-ready books — connected in one
                  simple system built for Nepali shops and small businesses.
                </p>
              </Reveal>

              <Reveal delay={180}>
                <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                  <a
                    href="/register"
                    className="group inline-flex items-center justify-center gap-2.5 rounded-full bg-ink-950 px-6 py-3.5 text-[14px] font-extrabold text-white shadow-soft transition-all hover:-translate-y-0.5 hover:bg-ink-800"
                  >
                    Create your business
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10 transition-transform group-hover:translate-x-0.5">
                      <Icon name="arrow-right" size={13} />
                    </span>
                  </a>
                  <a
                    href="/login"
                    className="group inline-flex items-center justify-center gap-2 rounded-full border border-line bg-white px-6 py-3.5 text-[14px] font-bold text-ink-900 shadow-soft transition-all hover:-translate-y-0.5 hover:border-ink-300"
                  >
                    <Icon name="lock" size={14} className="text-brand-600" />
                    Sign in to your software
                  </a>
                  <a
                    href="#product"
                    className="group inline-flex items-center justify-center gap-2.5 rounded-full border border-line bg-white px-6 py-3.5 text-[14px] font-bold text-ink-900 shadow-soft transition-all hover:-translate-y-0.5 hover:border-ink-300"
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                      <Icon name="play" size={10} className="ml-0.5" />
                    </span>
                    See it in action
                  </a>
                </div>
              </Reveal>

              <Reveal delay={240}>
                <ul className="mt-9 flex flex-wrap gap-x-5 gap-y-2.5">
                  {["NPR & BS dates", "Nepali + English", "Phone, tablet & desktop"].map(
                    (item) => (
                      <li
                        key={item}
                        className="flex items-center gap-1.5 text-[11.5px] font-bold text-ink-500"
                      >
                        <Icon name="check" size={13} className="text-brand-600" />
                        {item}
                      </li>
                    ),
                  )}
                </ul>
              </Reveal>
            </div>

            <Reveal delay={160} className="lg:pl-2">
              <DashboardMock />
              <p className="mx-auto mt-6 flex max-w-md items-center justify-center gap-2 text-center text-[10.5px] font-semibold leading-relaxed text-ink-400">
                <Icon name="refresh" size={12} className="shrink-0 text-brand-600" />
                One bill updates stock, khata, cash and VAT — at the same time.
              </p>
            </Reveal>
          </div>

          {/* Connected core marquee */}
          <div className="border-y border-line bg-white/70 py-5 backdrop-blur">
            <div className="shell">
              <p className="mb-4 text-center text-[9.5px] font-extrabold uppercase tracking-[0.2em] text-ink-400">
                One connected core · no double entry
              </p>
              <div className="mask-fade-x overflow-hidden">
                <div className="flex w-max animate-marquee gap-2.5 hover:[animation-play-state:paused]">
                  {[0, 1].map((copy) => (
                    <div
                      key={copy}
                      aria-hidden={copy === 1}
                      className="flex shrink-0 gap-2.5"
                    >
                      {corePills.map((pill) => (
                        <span
                          key={`${copy}-${pill.label}`}
                          className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-line bg-sand-50 px-3.5 py-2 text-[11.5px] font-bold text-ink-600"
                        >
                          <Icon name={pill.icon} size={13} className="text-brand-600" />
                          {pill.label}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Problem / after ──────────────────────────────────── */}
        <section className="bg-sand-50 py-20 sm:py-24 lg:py-28">
          <div className="shell grid items-center gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:gap-20">
            <Reveal>
              <SectionHeading
                eyebrow="Why Saathi"
                title={
                  <>
                    Your business isn&apos;t complicated.
                    <br />
                    <span className="text-ink-400">Your tools are.</span>
                  </>
                }
                body="A bill gets typed into one app, stock into a notebook, khata into a diary, and VAT into a spreadsheet at month-end. Every re-entry is a chance to be wrong."
              />

              <div className="mt-8 space-y-3">
                {[
                  { icon: "receipt" as const, label: "Billing app", note: "knows the sale, not the stock" },
                  { icon: "book" as const, label: "Khata diary", note: "knows the credit, not the invoice" },
                  { icon: "box" as const, label: "Stock notebook", note: "knows the count, not the cost" },
                  { icon: "calculator" as const, label: "VAT spreadsheet", note: "rebuilt by hand every month" },
                ].map((item, index) => (
                  <div
                    key={item.label}
                    className={`flex items-center gap-3 rounded-xl border border-dashed border-sand-300 bg-white/50 px-3.5 py-2.5 ${
                      ["", "sm:ml-3.5", "sm:ml-7", "sm:ml-10"][index] ?? ""
                    }`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sand-200/70 text-ink-500">
                      <Icon name={item.icon} size={14} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12px] font-bold text-ink-800">{item.label}</p>
                      <p className="truncate text-[10.5px] text-ink-400">{item.note}</p>
                    </div>
                    <span className="ml-auto hidden rounded-full bg-red-50 px-2 py-0.5 text-[8.5px] font-extrabold uppercase tracking-wide text-red-500 sm:block">
                      disconnected
                    </span>
                  </div>
                ))}
              </div>
            </Reveal>

            <Reveal delay={100}>
              <div className="relative overflow-hidden rounded-[28px] bg-ink-950 p-6 text-white shadow-lift sm:p-8">
                <div aria-hidden="true" className="grid-lines absolute inset-0 opacity-60" />
                <div
                  aria-hidden="true"
                  className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-brand-500/20 blur-3xl"
                />
                <div className="relative">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-brand-300">
                      With Saathi
                    </p>
                    <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[9px] font-bold text-white/70">
                      <span className="h-1.5 w-1.5 rounded-full bg-brand-400" />
                      Live
                    </span>
                  </div>
                  <h3 className="mt-2 text-2xl font-bold tracking-[-0.03em]">
                    One entry. Every record updates.
                  </h3>
                  <p className="mt-2 max-w-sm text-[12.5px] leading-relaxed text-white/50">
                    A Rs 2,227 bill at the counter quietly writes everything else — with
                    no second data entry.
                  </p>

                  <div className="mt-6 space-y-2">
                    {[
                      { title: "Bill #0142 issued", detail: "Basmati rice + butter + oil", value: "Rs 2,227", icon: "receipt" as const },
                      { title: "Stock reduced", detail: "3 units across 3 SKUs", value: "−3", icon: "box" as const },
                      { title: "Cash recorded", detail: "Cash drawer updated instantly", value: "+2,227", icon: "banknote" as const },
                      { title: "VAT posted", detail: "Output VAT at 13%", value: "256.23", icon: "calculator" as const },
                      { title: "Journal balanced", detail: "Dr 3,831.23 = Cr 3,831.23", value: "✓", icon: "check-circle" as const },
                    ].map((row, index) => (
                      <div
                        key={row.title}
                        className="group flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.05] px-3 py-2.5 transition-colors hover:bg-white/[0.08]"
                        style={{ transitionDelay: `${index * 30}ms` }}
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-400/15 text-brand-300">
                          <Icon name={row.icon} size={14} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11.5px] font-bold">{row.title}</p>
                          <p className="truncate text-[9.5px] text-white/40">{row.detail}</p>
                        </div>
                        <span className="shrink-0 text-[11px] font-extrabold tabular text-brand-300">
                          {row.value}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 flex items-center gap-2 rounded-xl bg-gold-400 px-3.5 py-2.5 text-ink-950">
                    <Icon name="sparkles" size={15} className="shrink-0" />
                    <p className="text-[10.5px] font-extrabold leading-snug">
                      Month-end becomes a review, not a reconstruction.
                    </p>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── Features ─────────────────────────────────────────── */}
        <section id="features" className="relative border-y border-line bg-white py-20 sm:py-24 lg:py-28">
          <div className="shell">
            <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
              <Reveal>
                <SectionHeading
                  eyebrow="Everything in one place"
                  title={
                    <>
                      The whole operation.
                      <br />
                      <span className="text-ink-400">None of the busywork.</span>
                    </>
                  }
                />
              </Reveal>
              <Reveal delay={80}>
                <p className="max-w-xs text-[13px] leading-relaxed text-muted md:text-right">
                  Built as one system, not a bundle of apps. Shared customers, catalogue,
                  tax rules and books across every module.
                </p>
              </Reveal>
            </div>

            <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <Reveal className="md:col-span-2">
                <FeatureCard
                  icon="receipt"
                  title="POS & billing that keeps up"
                  body="Scan, discount, split payments and print in seconds. Cash, QR and khata credit stay distinct — and a reprint never creates a second sale."
                  className="h-full"
                >
                  <div className="grid gap-3 rounded-xl bg-sand-50 p-4 sm:grid-cols-[1fr_0.85fr]">
                    <div>
                      <div className="flex items-center gap-2 rounded-lg border border-line bg-white px-2.5 py-2 text-[10px] font-semibold text-ink-400">
                        <Icon name="scan" size={12} />
                        Scan or search…
                        <span className="ml-auto rounded bg-sand-100 px-1.5 py-0.5 text-[7.5px] font-bold">F2</span>
                      </div>
                      <div className="mt-2 space-y-1.5">
                        {[
                          ["Basmati Rice 5kg", "1 × 1,450", "1,450.00"],
                          ["Amul Butter 100g", "2 × 118", "236.00"],
                          ["Sunflower Oil 1L", "1 × 285", "285.00"],
                        ].map(([name, qty, total]) => (
                          <div key={name} className="flex items-center justify-between gap-2 rounded-md bg-white px-2.5 py-1.5">
                            <div>
                              <p className="text-[8.5px] font-bold text-ink-800">{name}</p>
                              <p className="text-[7px] text-ink-400">{qty}</p>
                            </div>
                            <span className="text-[8.5px] font-bold text-ink-800 tabular">{total}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-col justify-between rounded-lg bg-ink-950 p-3 text-white">
                      <div>
                        <p className="text-[7.5px] font-bold uppercase tracking-[0.12em] text-white/40">Total</p>
                        <p className="mt-1 text-[18px] font-extrabold tracking-tight tabular">Rs 2,227.23</p>
                        <p className="mt-0.5 text-[8px] text-white/40">incl. VAT 256.23</p>
                      </div>
                      <div>
                        <div className="mt-3 grid grid-cols-3 gap-1">
                          {["Cash", "QR", "Khata"].map((method, index) => (
                            <span
                              key={method}
                              className={`rounded-md py-1.5 text-center text-[7px] font-bold ${
                                index === 0 ? "bg-brand-500 text-white" : "bg-white/10 text-white/60"
                              }`}
                            >
                              {method}
                            </span>
                          ))}
                        </div>
                        <div className="mt-1.5 flex items-center justify-center gap-1.5 rounded-md bg-white py-1.5 text-[8px] font-extrabold text-ink-950">
                          <Icon name="printer" size={10} /> Print bill
                        </div>
                      </div>
                    </div>
                  </div>
                </FeatureCard>
              </Reveal>

              <Reveal delay={60}>
                <FeatureCard
                  icon="box"
                  title="Stock you can actually trust"
                  body="One movement ledger behind every sale, return, transfer and count. Batches, expiry and reorder levels included."
                  className="h-full"
                >
                  <div className="rounded-xl bg-sand-50 p-4">
                    {[
                      { name: "Sunflower Oil 1L", qty: 38, max: 50, tone: "bg-brand-500" },
                      { name: "Amul Butter 100g", qty: 4, max: 50, tone: "bg-amber-400" },
                      { name: "Basmati Rice 5kg", qty: 2, max: 50, tone: "bg-red-400" },
                    ].map((item) => (
                      <div key={item.name} className="mb-3 last:mb-0">
                        <div className="mb-1 flex items-center justify-between">
                          <p className="text-[8.5px] font-bold text-ink-700">{item.name}</p>
                          <span className="text-[8px] font-extrabold text-ink-500 tabular">{item.qty} left</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-sand-200">
                          <div className={`h-full rounded-full ${item.tone}`} style={{ width: `${(item.qty / item.max) * 100}%` }} />
                        </div>
                      </div>
                    ))}
                    <p className="mt-3 flex items-center gap-1 text-[7.5px] font-bold text-amber-700">
                      <Icon name="bell" size={9} /> Reorder before you run out
                    </p>
                  </div>
                </FeatureCard>
              </Reveal>

              <Reveal delay={40}>
                <FeatureCard
                  icon="book"
                  title="Khata, clear as day"
                  body="Customer and supplier balances, partial settlements, due dates and aging. Send a statement without opening a diary."
                  className="h-full"
                >
                  <div className="rounded-xl bg-sand-50 p-4">
                    {[
                      { name: "Anita Sharma", meta: "Due in 3 days", amount: "3,200", tone: "text-amber-700" },
                      { name: "Ram Kirana", meta: "12 days overdue", amount: "8,450", tone: "text-red-500" },
                      { name: "Sunrise Hotel", meta: "Cleared today", amount: "0", tone: "text-brand-700" },
                    ].map((customer) => (
                      <div key={customer.name} className="flex items-center gap-2 border-b border-line/70 py-1.5 last:border-0">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[7px] font-extrabold text-ink-500 ring-1 ring-line">
                          {customer.name.split(" ").map((word) => word[0]).join("")}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[8.5px] font-bold text-ink-800">{customer.name}</p>
                          <p className={`text-[6.5px] font-semibold ${customer.tone}`}>{customer.meta}</p>
                        </div>
                        <span className="text-[8.5px] font-extrabold text-ink-900 tabular">Rs {customer.amount}</span>
                      </div>
                    ))}
                  </div>
                </FeatureCard>
              </Reveal>

              <Reveal delay={80}>
                <FeatureCard
                  icon="truck"
                  title="Purchases without double entry"
                  body="Goods receipt and supplier invoice matched once. Duplicates flagged, returns reversed properly, landed costs evidenced."
                  className="h-full"
                >
                  <div className="rounded-xl bg-sand-50 p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-ink-400">Supplier bill</p>
                      <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[6.5px] font-extrabold text-brand-700">Matched</span>
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {[
                        ["Goods received", "50 units", "✓"],
                        ["Invoice qty", "50 units", "✓"],
                        ["Price & VAT", "Agrees", "✓"],
                      ].map(([label, value, tick]) => (
                        <div key={label} className="flex items-center justify-between rounded-md bg-white px-2 py-1.5 text-[8px]">
                          <span className="font-semibold text-ink-500">{label}</span>
                          <span className="flex items-center gap-1 font-bold text-ink-800">
                            {value} <span className="text-brand-600">{tick}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </FeatureCard>
              </Reveal>

              <Reveal delay={120} className="md:col-span-2">
                <FeatureCard
                  icon="qr"
                  title="Payments that reconcile themselves"
                  body="Request a dynamic QR for an exact amount, verify it server-side, and match the settlement — gross, fee and net. No screenshots, no guesswork."
                  className="h-full"
                >
                  <div className="grid gap-3 rounded-xl bg-sand-50 p-4 sm:grid-cols-[0.8fr_1.2fr]">
                    <div className="flex items-center gap-3 rounded-lg bg-white p-2.5 ring-1 ring-line">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-ink-950 text-white">
                        <Icon name="qr" size={28} />
                      </span>
                      <div>
                        <p className="text-[8px] font-bold text-ink-400">Scan to pay</p>
                        <p className="text-[11px] font-extrabold text-ink-950 tabular">Rs 2,227.23</p>
                        <p className="mt-0.5 text-[6.5px] text-ink-400">Invoice #0142 · expires 5 min</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {["Created", "QR ready", "Pending", "Verified paid"].map((state, index) => (
                        <span
                          key={state}
                          className={`rounded-full px-2 py-1 text-[7px] font-bold ${
                            index < 3 ? "bg-brand-50 text-brand-700" : "bg-brand-600 text-white"
                          }`}
                        >
                          {state}
                        </span>
                      ))}
                      <span className="ml-auto text-[7px] font-semibold text-ink-400 sm:ml-0">
                        Settlement tracked separately
                      </span>
                    </div>
                  </div>
                </FeatureCard>
              </Reveal>

              <Reveal delay={100}>
                <FeatureCard
                  icon="calculator"
                  title="Books that balance"
                  body="Every posted document writes a balanced journal. Period close, amendments and report snapshots keep history honest."
                  className="h-full"
                >
                  <div className="space-y-1.5 rounded-xl bg-sand-50 p-4">
                    {[
                      ["Cash", "2,227.23", ""],
                      ["Sales", "", "1,971.00"],
                      ["Output VAT", "", "256.23"],
                    ].map(([account, debit, credit]) => (
                      <div key={account} className="flex items-center justify-between rounded-md bg-white px-2 py-1.5 text-[8px]">
                        <span className="font-semibold text-ink-600">{account}</span>
                        <span className="flex gap-3 tabular">
                          <span className="w-10 text-right font-bold text-ink-800">{debit || "—"}</span>
                          <span className="w-10 text-right font-bold text-ink-800">{credit || "—"}</span>
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between rounded-md bg-brand-600 px-2 py-1.5 text-[8px] font-extrabold text-white">
                      <span>Balanced</span>
                      <span className="flex items-center gap-1"><Icon name="check" size={9} /> Dr = Cr</span>
                    </div>
                  </div>
                </FeatureCard>
              </Reveal>
            </div>
          </div>
        </section>

        {/* ── Product tour ─────────────────────────────────────── */}
        <section id="product" className="bg-sand-50 py-20 sm:py-24 lg:py-28">
          <div className="shell">
            <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
              <Reveal>
                <SectionHeading
                  eyebrow="Product tour"
                  title={
                    <>
                      One system.
                      <br />
                      <span className="text-ink-400">Every counter, every book.</span>
                    </>
                  }
                />
              </Reveal>
              <Reveal delay={80}>
                <p className="max-w-[19rem] text-[13px] leading-relaxed text-muted md:text-right">
                  Tap through the parts of Saathi your team will actually use every day.
                  No jargon, no demos that only work on a big screen.
                </p>
              </Reveal>
            </div>

            <div className="mt-10">
              <ProductTour />
            </div>
          </div>
        </section>

        {/* ── Industries / orders ──────────────────────────────── */}
        <section id="industries" className="border-y border-line bg-white py-20 sm:py-24 lg:py-28">
          <div className="shell">
            <Reveal>
              <SectionHeading
                eyebrow="Made for how you work"
                title={
                  <>
                    Not just a shop.
                    <br />
                    <span className="text-ink-400">However you earn.</span>
                  </>
                }
                body="Turn on the capabilities your business needs. Customers, catalogue, tax, payments and books stay in one place — so growth never means a second accounting system."
                align="center"
              />
            </Reveal>

            <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {industries.map((industry, index) => (
                <Reveal key={industry.title} delay={index * 40}>
                  <div className="group h-full rounded-2xl border border-line bg-sand-50 p-5 transition-all hover:-translate-y-1 hover:border-brand-200 hover:bg-white hover:shadow-card">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-brand-700 ring-1 ring-line transition-colors group-hover:bg-brand-600 group-hover:text-white group-hover:ring-brand-600">
                      <Icon name={industry.icon} size={19} />
                    </span>
                    <h3 className="mt-3.5 text-[14.5px] font-bold tracking-[-0.01em] text-ink-950">
                      {industry.title}
                    </h3>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{industry.body}</p>
                  </div>
                </Reveal>
              ))}
            </div>

            <Reveal delay={120}>
              <div className="mt-5 grid gap-3 rounded-2xl border border-line bg-sand-100/70 p-5 sm:grid-cols-3 sm:p-6">
                {[
                  { title: "Quotes & job cards", body: "Specifications, approvals, production status and pickup — separate from the invoice.", icon: "layers" as const },
                  { title: "Deposits & milestones", body: "Track advances as liabilities until the work is recognised, with payments allocated properly.", icon: "wallet" as const },
                  { title: "Recurring services", body: "Monthly contracts generate exactly one billing occurrence per period. Retries can’t duplicate invoices.", icon: "calendar" as const },
                ].map((item) => (
                  <div key={item.title} className="flex gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 ring-1 ring-line">
                      <Icon name={item.icon} size={16} />
                    </span>
                    <div>
                      <p className="text-[12.5px] font-bold text-ink-900">{item.title}</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted">{item.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── Nepal-ready ──────────────────────────────────────── */}
        <section id="nepal" className="bg-sand-50 py-20 sm:py-24 lg:py-28">
          <div className="shell grid items-center gap-12 lg:grid-cols-[1fr_0.9fr] lg:gap-20">
            <Reveal>
              <SectionHeading
                eyebrow="Nepal-first by design"
                title={
                  <>
                    Your currency.
                    <br />
                    Your calendar.
                    <br />
                    <span className="text-brand-700">Your tax format.</span>
                  </>
                }
                body="Most business software is translated for Nepal. Saathi is designed here — from the way a bill is printed to the way a fiscal year closes."
              />

              <div className="mt-8 grid gap-4 sm:grid-cols-2">
                {[
                  { icon: "banknote" as const, title: "NPR, to the paisa", body: "Rs 1,24,500 formatting and exact minor-unit money. No rounded-off surprises." },
                  { icon: "calendar" as const, title: "BS & AD, side by side", body: "Mangsir 30, 2083 · Dec 16, 2026 — with tested date conversion." },
                  { icon: "clock" as const, title: "Kathmandu time", body: "Asia/Kathmandu timestamps and fiscal-period boundaries stored canonically." },
                  { icon: "file" as const, title: "Kharid & Bikri", body: "Purchase and sales registers, VAT worksheets and financial statements." },
                  { icon: "language" as const, title: "Nepali + English", body: "Switch language without losing the numbers or the audit trail." },
                  { icon: "building" as const, title: "Many branches", body: "Branch-scoped stock, series and permissions — one set of books." },
                ].map((item) => (
                  <div key={item.title} className="flex gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                      <Icon name={item.icon} size={16} />
                    </span>
                    <div>
                      <p className="text-[13px] font-bold text-ink-900">{item.title}</p>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{item.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Reveal>

            <Reveal delay={100}>
              <div className="relative">
                <div aria-hidden="true" className="absolute -inset-4 -z-10 rounded-[36px] bg-[radial-gradient(60%_60%_at_50%_40%,rgba(58,186,134,0.2),transparent)] blur-xl" />
                <div className="mx-auto max-w-[340px] overflow-hidden rounded-[32px] border-[7px] border-ink-950 bg-ink-950 shadow-lift">
                  <div className="bg-sand-50">
                    <div className="flex items-center justify-between bg-white px-4 py-3">
                      <div className="flex items-center gap-2">
                        <LogoMark className="h-6 w-6" />
                        <span className="text-[10px] font-extrabold text-ink-950">Sita Store</span>
                      </div>
                      <span className="flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[7px] font-extrabold text-brand-700">
                        <span className="h-1 w-1 rounded-full bg-brand-500" /> Open
                      </span>
                    </div>
                    <div className="p-4">
                      <div className="flex items-center justify-between rounded-xl bg-white p-2.5 ring-1 ring-line">
                        <div>
                          <p className="text-[7px] font-bold uppercase tracking-[0.1em] text-ink-400">Today</p>
                          <p className="mt-0.5 text-[9px] font-bold text-ink-800">Mangsir 30, 2083</p>
                          <p className="text-[7px] text-ink-400">Wednesday · Dec 16, 2026</p>
                        </div>
                        <div className="flex gap-1">
                          <span className="rounded-md bg-ink-950 px-2 py-1 text-[7px] font-bold text-white">BS</span>
                          <span className="rounded-md bg-sand-100 px-2 py-1 text-[7px] font-bold text-ink-400">AD</span>
                        </div>
                      </div>

                      <div className="mt-2 rounded-xl bg-ink-950 p-3 text-white">
                        <p className="text-[7.5px] font-bold uppercase tracking-[0.12em] text-white/40">Today&apos;s sales</p>
                        <p className="mt-1 text-[22px] font-extrabold tracking-tight tabular">Rs 84,250</p>
                        <div className="mt-2 flex items-center gap-3 text-[7.5px]">
                          <span className="flex items-center gap-1 text-brand-300"><span className="h-1.5 w-1.5 rounded-full bg-brand-400" /> Cash 32,400</span>
                          <span className="flex items-center gap-1 text-white/50"><span className="h-1.5 w-1.5 rounded-full bg-gold-400" /> QR 29,000</span>
                          <span className="flex items-center gap-1 text-white/50"><span className="h-1.5 w-1.5 rounded-full bg-white/30" /> Khata 22,850</span>
                        </div>
                      </div>

                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <div className="rounded-xl bg-white p-2.5 ring-1 ring-line">
                          <p className="text-[7px] font-bold text-ink-400">VAT payable</p>
                          <p className="mt-0.5 text-[11px] font-extrabold text-ink-950 tabular">Rs 76,900</p>
                          <p className="mt-1 rounded bg-amber-50 px-1 py-0.5 text-[6px] font-bold text-amber-700">2 bills to review</p>
                        </div>
                        <div className="rounded-xl bg-white p-2.5 ring-1 ring-line">
                          <p className="text-[7px] font-bold text-ink-400">Khata due</p>
                          <p className="mt-0.5 text-[11px] font-extrabold text-ink-950 tabular">Rs 1,24,500</p>
                          <p className="mt-1 rounded bg-red-50 px-1 py-0.5 text-[6px] font-bold text-red-500">7 overdue</p>
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-between rounded-xl bg-white px-3 py-2.5 ring-1 ring-line">
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                            <Icon name="qr" size={13} />
                          </span>
                          <div>
                            <p className="text-[8px] font-bold text-ink-900">Collect payment</p>
                            <p className="text-[6.5px] text-ink-400">Dynamic QR · exact amount</p>
                          </div>
                        </div>
                        <Icon name="arrow-right" size={12} className="text-ink-300" />
                      </div>

                      <div className="mt-3 flex items-center justify-center gap-1 text-[6.5px] font-semibold text-ink-400">
                        <Icon name="shield" size={8} /> Your data · your books · your bank
                      </div>
                    </div>
                  </div>
                </div>
                <div className="mx-auto mt-4 flex max-w-[300px] items-center justify-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-[10px] font-bold text-ink-500 shadow-soft">
                  <Icon name="globe" size={12} className="text-brand-600" />
                  Built in Nepal. Ready for Nepali businesses.
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── Security ─────────────────────────────────────────── */}
        <section id="security" className="relative overflow-hidden bg-ink-950 py-20 text-white sm:py-24 lg:py-28">
          <div aria-hidden="true" className="grid-lines absolute inset-0 opacity-70" />
          <div aria-hidden="true" className="absolute -left-32 top-0 h-[420px] w-[420px] rounded-full bg-brand-600/20 blur-3xl" />
          <div aria-hidden="true" className="absolute -right-20 bottom-0 h-[320px] w-[320px] rounded-full bg-gold-500/10 blur-3xl" />

          <div className="shell relative">
            <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
              <Reveal>
                <SectionHeading
                  eyebrow="Trust & control"
                  title={
                    <>
                      Built to hold
                      <br />
                      <span className="text-brand-300">your real books.</span>
                    </>
                  }
                  body="Your ledger is not a draft. Saathi is designed around separation, permissions and an audit trail — so a mistake can be corrected without rewriting history."
                  light
                />
                <div className="mt-8 flex flex-wrap gap-2">
                  {["Role-based access", "Audit trail", "Immutable postings", "Encrypted backups"].map((item) => (
                    <span key={item} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[10.5px] font-bold text-white/70">
                      <Icon name="check" size={11} className="text-brand-300" />
                      {item}
                    </span>
                  ))}
                </div>
              </Reveal>

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { icon: "users" as const, title: "Right people, right access", body: "Owners, managers, cashiers, inventory staff and accountants each get action-level permissions." },
                  { icon: "database" as const, title: "Tenant-isolated data", body: "Business records are scoped server-side on every request — never trusted from a URL." },
                  { icon: "lock" as const, title: "Nothing silently edited", body: "Posted documents are immutable. Corrections use authorised reversals and link to the original." },
                  { icon: "user-check" as const, title: "Accountant by invitation", body: "Your accountant sees only the businesses that invite them, with a review queue and no platform-wide access." },
                  { icon: "clock" as const, title: "Backups you can restore", body: "Encrypted backups, point-in-time recovery where available, and restore drills before release." },
                  { icon: "shield" as const, title: "Security is a release gate", body: "No critical vulnerabilities, no cross-tenant access, and approved payment integration before launch." },
                ].map((item, index) => (
                  <Reveal key={item.title} delay={index * 50}>
                    <div className="h-full rounded-2xl border border-white/[0.08] bg-white/[0.04] p-5 transition-colors hover:bg-white/[0.07]">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-400/15 text-brand-300">
                        <Icon name={item.icon} size={17} />
                      </span>
                      <h3 className="mt-3 text-[13.5px] font-bold leading-snug">{item.title}</h3>
                      <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/45">{item.body}</p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>

            <Reveal delay={100}>
              <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                <p className="text-[11.5px] font-semibold leading-relaxed text-white/50">
                  Built on a deliberately boring stack: Next.js, PostgreSQL, strict TypeScript and
                  transactional posting.
                </p>
                <p className="flex items-center gap-2 text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-brand-300">
                  <Icon name="check-circle" size={13} /> Designed for audit
                </p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── Onboarding ───────────────────────────────────────── */}
        <section id="how" className="border-b border-line bg-white py-20 sm:py-24 lg:py-28">
          <div className="shell">
            <div className="grid gap-12 lg:grid-cols-[0.92fr_1.08fr] lg:gap-20">
              <Reveal>
                <SectionHeading
                  eyebrow="Getting started"
                  title={
                    <>
                      From notebook
                      <br />
                      to one system.
                      <br />
                      <span className="text-ink-400">Without losing history.</span>
                    </>
                  }
                  body="Moving software is easy. Moving the truth is harder. Saathi onboards your real business — including the parts that are messy."
                />

                <div className="mt-8 rounded-2xl border border-brand-200 bg-brand-50/70 p-5">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 ring-1 ring-brand-200">
                      <Icon name="receipt" size={17} />
                    </span>
                    <div>
                      <p className="text-[13px] font-bold text-ink-900">Already running a shop?</p>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-ink-600">
                        Import around 500 SKUs at once, flag missing or underbilled invoices as
                        legacy cases, and keep trading lawfully while they are reviewed. No
                        fictional purchases to force a balance.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {["Original documents kept", "Unknown stays unknown", "Accountant approves"].map((tag) => (
                          <span key={tag} className="rounded-full bg-white px-2 py-1 text-[8.5px] font-bold text-brand-800 ring-1 ring-brand-200">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </Reveal>

              <div className="relative">
                <div aria-hidden="true" className="absolute bottom-6 left-9 top-6 w-px bg-gradient-to-b from-brand-300 via-line to-transparent sm:left-11" />
                <div className="space-y-3">
                  {[
                    { step: "01", title: "Set up your business", body: "Legal name, PAN/VAT status, fiscal year, branches and tax periods. Invite your accountant and choose a cutover date.", icon: "store" as const, time: "Day 1" },
                    { step: "02", title: "Bring in opening balances", body: "Count stock, import products, cash, bank, receivables and payables. Preview every row before anything posts.", icon: "database" as const, time: "Days 1–3" },
                    { step: "03", title: "Open the counter", body: "Bill, collect, purchase and transfer with the team. Training is task-based, not an accounting course.", icon: "receipt" as const, time: "Week 1" },
                    { step: "04", title: "Close with confidence", body: "Reconcile cash drawer, verified QR and khata. Reports build from posted records; your accountant reviews before filing.", icon: "check-circle" as const, time: "Month-end" },
                  ].map((item, index) => (
                    <Reveal key={item.step} delay={index * 70}>
                      <div className="relative rounded-2xl border border-line bg-sand-50 p-4 transition-colors hover:border-brand-200 hover:bg-white sm:p-5">
                        <div className="flex items-start gap-4">
                          <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-4 border-white bg-brand-600 text-[10px] font-extrabold text-white shadow-sm sm:h-12 sm:w-12 sm:text-[11px]">
                            {item.step}
                          </span>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="flex items-center gap-2 text-[14.5px] font-bold text-ink-950">
                                <Icon name={item.icon} size={14} className="text-brand-600" />
                                {item.title}
                              </h3>
                              <span className="rounded-full bg-sand-100 px-2 py-0.5 text-[8px] font-extrabold uppercase tracking-wide text-ink-400">
                                {item.time}
                              </span>
                            </div>
                            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{item.body}</p>
                          </div>
                        </div>
                      </div>
                    </Reveal>
                  ))}
                </div>
              </div>
            </div>

            <Reveal delay={120}>
              <div className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { value: "< 30s", label: "target ordinary checkout", note: "design goal" },
                  { value: "100%", label: "posted journals balanced", note: "design requirement" },
                  { value: "500", label: "SKUs importable at once", note: "with preview & rollback" },
                  { value: "BS · AD", label: "both calendars, every record", note: "Nepali-first dates" },
                ].map((stat) => (
                  <div key={stat.label} className="bg-white px-5 py-6 text-center sm:px-4">
                    <p className="text-[1.9rem] font-extrabold tracking-[-0.04em] text-ink-950 tabular">{stat.value}</p>
                    <p className="mt-1 text-[11px] font-bold text-ink-600">{stat.label}</p>
                    <p className="mt-0.5 text-[8.5px] font-semibold uppercase tracking-[0.1em] text-ink-300">{stat.note}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-center text-[9px] font-medium text-ink-300">
                Design targets from the product blueprint.
              </p>
            </Reveal>
          </div>
        </section>

        {/* ── Get started ──────────────────────────────────────── */}
        <section id="get-started" className="relative overflow-hidden bg-ink-950 py-20 text-white sm:py-24 lg:py-28">
          <div aria-hidden="true" className="grid-lines absolute inset-0 opacity-50" />
          <div aria-hidden="true" className="absolute -right-24 top-0 h-[460px] w-[460px] rounded-full bg-brand-600/25 blur-3xl" />
          <div aria-hidden="true" className="absolute -bottom-24 left-0 h-[320px] w-[320px] rounded-full bg-gold-500/10 blur-3xl" />

          <div className="shell relative grid items-start gap-12 lg:grid-cols-[1fr_0.85fr] lg:gap-16">
            <Reveal>
              <p className="eyebrow !text-brand-300">
                <span className="h-1.5 w-1.5 rounded-full bg-gold-400" />
                Get started online
              </p>
              <h2 className="h2 mt-4 text-white">
                Create your business
                <br />
                <span className="text-brand-300">in Saathi.</span>
              </h2>
              <p className="lede mt-5 max-w-lg !text-white/55">
                Saathi is live management software, not a trial. Request your business
                workspace, get a subscription plan assigned, and sign in from anywhere to
                run your whole operation.
              </p>

              <ul className="mt-8 space-y-3.5">
                {[
                  "Your own login account and business workspace",
                  "Subscription plan with clear user and branch limits",
                  "Team access you control — staff, admins, accountants",
                  "Your data isolated from every other business",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3 text-[13px] font-semibold text-white/80">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-400/20 text-brand-300">
                      <Icon name="check" size={12} />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>

              <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/10 pt-6">
                <a href="mailto:hello@saathibusiness.com" className="flex items-center gap-2 text-[11.5px] font-bold text-white/60 transition-colors hover:text-white">
                  <Icon name="mail" size={14} className="text-brand-300" />
                  hello@saathibusiness.com
                </a>
                <span className="flex items-center gap-2 text-[11.5px] font-bold text-white/60">
                  <Icon name="globe" size={14} className="text-brand-300" />
                  Jhapa · Koshi · Nepal
                </span>
              </div>

              <p className="mt-6 max-w-md text-[10px] leading-relaxed text-white/30">
                Requests are reviewed by the Saathi team before a workspace is activated.
                Regulated features such as live QR payments launch as provider approvals land.
              </p>
            </Reveal>

            <Reveal delay={100}>
              <div className="rounded-3xl bg-white p-5 text-ink-950 shadow-lift sm:p-7">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-brand-700">
                  Three steps to your workspace
                </p>
                <ol className="mt-5 space-y-4">
                  {[
                    { step: "1", title: "Create your account", body: "Register with your name, email and password at /register — or continue with Google or Apple.", icon: "user-check" as const },
                    { step: "2", title: "Tell us about your business", body: "Business name, contact details and the plan you're interested in.", icon: "store" as const },
                    { step: "3", title: "Start your 7-day trial", body: "Your workspace opens instantly on a 7-day free trial. No approval wait, no card required.", icon: "check-circle" as const },
                  ].map((item) => (
                    <li key={item.step} className="flex items-start gap-3.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                        <Icon name={item.icon} size={16} />
                      </span>
                      <div>
                        <p className="text-[13.5px] font-extrabold text-ink-950">
                          <span className="mr-1 text-brand-500">{item.step}.</span> {item.title}
                        </p>
                        <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{item.body}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
                  <a
                    href="/register"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 py-3.5 text-[13px] font-extrabold text-white shadow-soft transition-all hover:-translate-y-0.5 hover:bg-brand-700"
                  >
                    Request my business
                    <Icon name="arrow-right" size={15} />
                  </a>
                  <a
                    href="/login"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-sand-50 px-5 py-3.5 text-[13px] font-bold text-ink-900 transition-colors hover:border-ink-300"
                  >
                    <Icon name="lock" size={14} className="text-brand-600" />
                    Sign in
                  </a>
                </div>
                <p className="mt-3.5 flex items-start gap-1.5 text-center text-[10px] font-medium leading-relaxed text-ink-400">
                  <Icon name="shield" size={11} className="mt-0.5 shrink-0 text-brand-600" />
                  Already a customer? Sign in above. New here? Your request takes about a minute.
                </p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── FAQ ──────────────────────────────────────────────── */}
        <section id="faq" className="bg-sand-50 py-20 sm:py-24 lg:py-28">
          <div className="shell grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
            <Reveal>
              <SectionHeading
                eyebrow="Straight answers"
                title={
                  <>
                    Questions,
                    <br />
                    <span className="text-ink-400">answered honestly.</span>
                  </>
                }
                body="No fine-print theatre. If a feature is still being built or waiting on approval, we say so."
              />
              <a
                href="mailto:hello@saathibusiness.com"
                className="mt-7 inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2.5 text-[12px] font-bold text-ink-800 shadow-soft transition-colors hover:border-brand-300"
              >
                <Icon name="mail" size={14} className="text-brand-600" />
                Ask us something else
              </a>
            </Reveal>

            <Reveal delay={80}>
              <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
                {faqs.map((faq) => (
                  <details key={faq.q} className="group px-5 py-1 sm:px-6">
                    <summary className="flex items-center justify-between gap-4 py-4 text-[13.5px] font-bold text-ink-900 transition-colors hover:text-brand-700 sm:text-[14px]">
                      {faq.q}
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sand-100 text-ink-500 transition-all group-open:rotate-180 group-open:bg-brand-50 group-open:text-brand-700">
                        <Icon name="chevron-down" size={13} />
                      </span>
                    </summary>
                    <p className="pb-5 pr-8 text-[12.5px] leading-relaxed text-muted">{faq.a}</p>
                  </details>
                ))}
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── Final CTA ────────────────────────────────────────── */}
        <section className="relative overflow-hidden border-t border-line bg-white py-16 sm:py-20">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(60%_100%_at_50%_100%,rgba(213,243,226,0.9),transparent)]"
          />
          <div className="shell relative flex flex-col items-center text-center">
            <LogoMark className="h-14 w-14 shadow-lift" />
            <h2 className="h2 mt-6 max-w-2xl">
              Ready to run the whole business
              <br />
              <span className="text-brand-700">from one place?</span>
            </h2>
            <p className="lede mt-5 max-w-lg">
              Bring your first shop, your messiest stock count and your busiest counter.
              We&apos;ll take it from there.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a
                href="/register"
                className="group inline-flex items-center justify-center gap-2.5 rounded-full bg-ink-950 px-7 py-3.5 text-[14px] font-extrabold text-white shadow-soft transition-all hover:-translate-y-0.5 hover:bg-ink-800"
              >
                Create your business
                <Icon name="arrow-right" size={15} className="transition-transform group-hover:translate-x-0.5" />
              </a>
              <a
                href="/login"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-line bg-white px-7 py-3.5 text-[14px] font-bold text-ink-900 shadow-soft transition-all hover:-translate-y-0.5 hover:border-ink-300"
              >
                <Icon name="lock" size={15} className="text-brand-600" />
                Sign in
              </a>
            </div>
            <p className="mt-7 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[10px] font-semibold text-ink-400">
              <span className="flex items-center gap-1"><Icon name="check" size={10} className="text-brand-600" /> Nepal-first</span>
              <span className="flex items-center gap-1"><Icon name="check" size={10} className="text-brand-600" /> Accountant-reviewed</span>
              <span className="flex items-center gap-1"><Icon name="check" size={10} className="text-brand-600" /> No invented numbers</span>
            </p>
          </div>
        </section>
      </main>

      {/* ── Footer ─────────────────────────────────────────────── */}
      <footer className="border-t border-line bg-sand-50">
        <div className="shell py-12 sm:py-16">
          <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div>
              <a href="#top" className="flex items-center gap-2.5" aria-label="Saathi Business home">
                <LogoMark className="h-9 w-9" />
                <span className="flex flex-col leading-none">
                  <span className="text-[16px] font-extrabold tracking-[-0.03em] text-ink-950">
                    Saathi<span className="text-brand-600"> Business</span>
                  </span>
                  <span className="mt-1 font-np text-[9px] font-semibold tracking-[0.18em] text-ink-500">
                    साथी बिजनेस
                  </span>
                </span>
              </a>
              <p className="mt-4 max-w-xs text-[12px] leading-relaxed text-muted">
                A Nepal-first business operating system. Enter once — billing, stock, khata,
                payments and tax-ready books follow.
              </p>
              <p className="mt-4 flex items-center gap-1.5 text-[10.5px] font-bold text-ink-500">
                <Icon name="leaf" size={13} className="text-brand-600" />
                Built in Nepal for Nepali businesses
              </p>
            </div>

            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-400">Product</p>
              <ul className="mt-3 space-y-2 text-[12px] font-semibold text-ink-600">
                <li><a href="#features" className="transition-colors hover:text-brand-700">Features</a></li>
                <li><a href="#product" className="transition-colors hover:text-brand-700">Product tour</a></li>
                <li><a href="#industries" className="transition-colors hover:text-brand-700">Industries</a></li>
                <li><a href="#nepal" className="transition-colors hover:text-brand-700">Nepal-ready</a></li>
              </ul>
            </div>

            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-400">Company</p>
              <ul className="mt-3 space-y-2 text-[12px] font-semibold text-ink-600">
                <li><a href="#how" className="transition-colors hover:text-brand-700">How it works</a></li>
                <li><a href="#security" className="transition-colors hover:text-brand-700">Security</a></li>
                <li><a href="/register" className="transition-colors hover:text-brand-700">Create your business</a></li>
                <li><a href="/login" className="transition-colors hover:text-brand-700">Sign in</a></li>
                <li><a href="#faq" className="transition-colors hover:text-brand-700">FAQ</a></li>
              </ul>
            </div>

            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-400">Get in touch</p>
              <ul className="mt-3 space-y-2 text-[12px] font-semibold text-ink-600">
                <li>
                  <a href="mailto:hello@saathibusiness.com" className="inline-flex items-center gap-1.5 transition-colors hover:text-brand-700">
                    <Icon name="mail" size={12} /> hello@saathibusiness.com
                  </a>
                </li>
                <li className="flex items-start gap-1.5 text-ink-500">
                  <Icon name="globe" size={12} className="mt-0.5 shrink-0" /> Birtamod, Jhapa
                  <br /> Koshi, Nepal
                </li>
              </ul>
              <a
                href="/register"
                className="mt-4 inline-flex items-center gap-1.5 text-[11.5px] font-extrabold text-brand-700 transition-colors hover:text-brand-800"
              >
                Create your business <Icon name="arrow-up-right" size={12} />
              </a>
            </div>
          </div>

          <div className="mt-10 rounded-xl border border-line bg-white/70 p-4">
            <p className="text-[10px] leading-relaxed text-ink-400">
              <strong className="font-bold text-ink-500">Product status:</strong> Saathi Business is
              online management software for subscribed businesses. Payment integration,
              electronic billing and regulated tax
              features are subject to provider and regulatory approvals. Reports are prepared for
              accountant review and are not filed automatically. All product screens shown
              are illustrative.
            </p>
          </div>

          <div className="mt-6 flex flex-col items-start justify-between gap-3 border-t border-line pt-6 sm:flex-row sm:items-center">
            <p className="text-[10.5px] font-medium text-ink-400">
              © 2026 A One Skills Tech Solution Pvt. Ltd. All rights reserved.
            </p>
            <p className="font-np text-[10.5px] font-semibold text-ink-400">
              साथी · तपाईंको व्यापार, एउटै ठाउँमा
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}
