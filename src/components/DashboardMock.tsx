import { Icon } from "./Icons";

function Sparkline() {
  return (
    <svg viewBox="0 0 320 96" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id="hero-chart-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#179d6c" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#179d6c" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[18, 40, 62, 84].map((y) => (
        <line
          key={y}
          x1="0"
          y1={y}
          x2="320"
          y2={y}
          stroke="#e4e7df"
          strokeWidth="1"
          strokeDasharray="3 5"
        />
      ))}
      <path
        d="M0 78 C18 74 26 62 44 63 C60 64 68 44 88 47 C106 50 116 56 134 49 C150 43 158 30 178 33 C196 36 204 22 224 25 C240 27 250 41 268 35 C284 30 298 18 320 20 L320 96 L0 96 Z"
        fill="url(#hero-chart-fill)"
      />
      <path
        d="M0 78 C18 74 26 62 44 63 C60 64 68 44 88 47 C106 50 116 56 134 49 C150 43 158 30 178 33 C196 36 204 22 224 25 C240 27 250 41 268 35 C284 30 298 18 320 20"
        fill="none"
        stroke="#0d7f57"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="320" cy="20" r="4.5" fill="#fff" stroke="#0d7f57" strokeWidth="2.5" />
    </svg>
  );
}

const nav = [
  { icon: "home" as const, label: "Dashboard", active: true },
  { icon: "receipt" as const, label: "Sales & POS" },
  { icon: "truck" as const, label: "Purchases" },
  { icon: "box" as const, label: "Inventory", badge: "6" },
  { icon: "book" as const, label: "Khata" },
  { icon: "wallet" as const, label: "Payments" },
  { icon: "chart" as const, label: "Reports" },
];

const invoices = [
  { id: "SB-2083/0142", name: "Sita Traders", meta: "Cash · 10:42 AM", amount: "2,450", status: "Paid", tone: "brand" },
  { id: "SB-2083/0141", name: "Ram Kirana", meta: "Fonepay · 10:31 AM", amount: "1,180", status: "Verified", tone: "blue" },
  { id: "SB-2083/0140", name: "Anita Sharma", meta: "Khata · 9:58 AM", amount: "3,200", status: "Credit", tone: "gold" },
];

const toneClass: Record<string, string> = {
  brand: "bg-brand-50 text-brand-700 ring-brand-200",
  blue: "bg-sky-50 text-sky-700 ring-sky-200",
  gold: "bg-amber-50 text-amber-700 ring-amber-200",
};

export function DashboardMock() {
  return (
    <div className="relative mx-auto w-full max-w-[720px]">
      <div
        aria-hidden="true"
        className="absolute -inset-x-10 -top-8 bottom-6 -z-10 rounded-[44px] bg-[radial-gradient(60%_60%_at_70%_10%,rgba(58,186,134,0.24),transparent),radial-gradient(50%_50%_at_10%_80%,rgba(242,196,91,0.22),transparent)] blur-2xl"
      />

      <div className="relative rounded-[26px] border border-ink-900/10 bg-white/80 p-1.5 shadow-lift backdrop-blur">
        <div className="overflow-hidden rounded-[20px] border border-line bg-[#f7f8f4]">
          <div className="flex items-center gap-3 border-b border-line bg-white px-4 py-2.5">
            <div className="hidden gap-1.5 sm:flex" aria-hidden="true">
              <span className="h-2 w-2 rounded-full bg-[#e7b2a8]" />
              <span className="h-2 w-2 rounded-full bg-[#ecd39a]" />
              <span className="h-2 w-2 rounded-full bg-[#a8d8bb]" />
            </div>
            <div className="mx-auto flex min-w-0 items-center gap-1.5 rounded-md bg-sand-100 px-3 py-1 text-[9px] font-semibold text-ink-500">
              <Icon name="lock" size={9} className="shrink-0" />
              <span className="truncate">app.saathibusiness.com</span>
            </div>
            <div className="flex items-center gap-2 text-ink-400" aria-hidden="true">
              <Icon name="search" size={12} />
              <Icon name="bell" size={12} />
            </div>
          </div>

          <div className="flex">
            <aside className="hidden w-[148px] shrink-0 flex-col justify-between bg-ink-950 px-2.5 py-4 text-white md:flex">
              <div>
                <div className="mb-4 flex items-center gap-2 px-1.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand-500/20 text-[10px] font-extrabold text-brand-200">
                    SB
                  </span>
                  <span className="text-[10.5px] font-bold tracking-tight">Sita Store</span>
                </div>
                <div className="mb-3 rounded-lg border border-white/10 bg-white/[0.06] px-2 py-1.5">
                  <p className="text-[7.5px] font-semibold uppercase tracking-[0.14em] text-white/40">Branch</p>
                  <p className="mt-0.5 flex items-center justify-between text-[9.5px] font-semibold text-white/90">
                    Main · Birtamod
                    <Icon name="chevron-down" size={10} className="text-white/50" />
                  </p>
                </div>
                <nav className="space-y-0.5" aria-hidden="true">
                  {nav.map((item) => (
                    <div
                      key={item.label}
                      className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[9.5px] font-semibold ${
                        item.active
                          ? "bg-brand-500/18 text-brand-100"
                          : "text-white/55"
                      }`}
                    >
                      <Icon name={item.icon} size={12} />
                      <span className="flex-1">{item.label}</span>
                      {item.badge && (
                        <span className="rounded-full bg-gold-400 px-1.5 text-[7.5px] font-extrabold text-ink-950">
                          {item.badge}
                        </span>
                      )}
                    </div>
                  ))}
                </nav>
              </div>
              <div className="rounded-lg border border-white/10 bg-white/[0.05] p-2">
                <p className="text-[7.5px] font-bold uppercase tracking-[0.12em] text-brand-200">
                  Accountant
                </p>
                <p className="mt-1 text-[8.5px] leading-snug text-white/50">
                  2 items need review before period close.
                </p>
              </div>
            </aside>

            <div className="min-w-0 flex-1 p-3.5 sm:p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[9px] font-semibold text-ink-400">Wednesday · Mangsir 30, 2083</p>
                  <h3 className="mt-0.5 text-[15px] font-extrabold tracking-[-0.02em] text-ink-950 sm:text-[17px]">
                    Namaste, Sita <span className="text-brand-500">·</span>
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="hidden items-center gap-1 rounded-full border border-line bg-white px-2 py-1 text-[8px] font-bold text-ink-600 sm:flex">
                    <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                    Live
                  </span>
                  <span className="flex items-center gap-1 rounded-full bg-brand-600 px-2.5 py-1.5 text-[8.5px] font-bold text-white shadow-sm">
                    <Icon name="qr" size={10} />
                    Collect
                  </span>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-line bg-white p-2.5">
                  <p className="text-[8px] font-semibold text-ink-400">Today&apos;s sales</p>
                  <p className="mt-1 text-[13px] font-extrabold tracking-tight text-ink-950 tabular">Rs 84,250</p>
                  <p className="mt-0.5 flex items-center gap-0.5 text-[7.5px] font-bold text-brand-600">
                    <Icon name="trend" size={8} /> 12.4% vs yesterday
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-white p-2.5">
                  <p className="text-[8px] font-semibold text-ink-400">Cash &amp; QR</p>
                  <p className="mt-1 text-[13px] font-extrabold tracking-tight text-ink-950 tabular">Rs 61,400</p>
                  <p className="mt-0.5 text-[7.5px] font-semibold text-ink-400">26 transactions</p>
                </div>
                <div className="rounded-lg border border-line bg-white p-2.5">
                  <p className="text-[8px] font-semibold text-ink-400">Receivables</p>
                  <p className="mt-1 text-[13px] font-extrabold tracking-tight text-ink-950 tabular">Rs 1,24,500</p>
                  <p className="mt-0.5 text-[7.5px] font-bold text-amber-600">7 invoices overdue</p>
                </div>
                <div className="rounded-lg border border-line bg-white p-2.5">
                  <p className="text-[8px] font-semibold text-ink-400">Low stock</p>
                  <p className="mt-1 text-[13px] font-extrabold tracking-tight text-ink-950 tabular">6 items</p>
                  <p className="mt-0.5 text-[7.5px] font-semibold text-ink-400">Reorder suggested</p>
                </div>
              </div>

              <div className="mt-2 grid gap-2 lg:grid-cols-[1.55fr_1fr]">
                <div className="rounded-lg border border-line bg-white p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[8px] font-bold uppercase tracking-[0.1em] text-ink-400">Sales this week</p>
                      <p className="text-[11px] font-extrabold text-ink-950">
                        Rs 4,86,200 <span className="text-[8px] font-bold text-brand-600">+8.2%</span>
                      </p>
                    </div>
                    <span className="rounded-md bg-sand-100 px-1.5 py-1 text-[7px] font-bold text-ink-500">
                      Last 7 days
                    </span>
                  </div>
                  <div className="mt-2 h-[72px]">
                    <Sparkline />
                  </div>
                  <div className="mt-1 flex justify-between text-[6.5px] font-semibold text-ink-300">
                    {["Thu", "Fri", "Sat", "Sun", "Mon", "Tue", "Wed"].map((day) => (
                      <span key={day}>{day}</span>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-line bg-white p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[8px] font-bold uppercase tracking-[0.1em] text-ink-400">Needs attention</p>
                    <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[7px] font-extrabold text-amber-700">3</span>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {[
                      { title: "Amul Butter 100g", meta: "4 left · reorder at 10", tone: "bg-amber-400" },
                      { title: "Basmati Rice 5kg", meta: "2 left · reorder at 8", tone: "bg-red-400" },
                      { title: "Supplier bill mismatch", meta: "1 invoice to review", tone: "bg-sky-400" },
                    ].map((item) => (
                      <div key={item.title} className="flex items-start gap-1.5 rounded-md bg-sand-50 px-1.5 py-1.5">
                        <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${item.tone}`} />
                        <div className="min-w-0">
                          <p className="truncate text-[8px] font-bold text-ink-800">{item.title}</p>
                          <p className="text-[7px] text-ink-400">{item.meta}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-2 rounded-lg border border-line bg-white">
                <div className="flex items-center justify-between border-b border-line px-3 py-2">
                  <p className="text-[8px] font-bold uppercase tracking-[0.1em] text-ink-400">Recent bills</p>
                  <span className="text-[7.5px] font-bold text-brand-700">View all</span>
                </div>
                <div className="divide-y divide-line/70">
                  {invoices.map((invoice) => (
                    <div key={invoice.id} className="flex items-center gap-2 px-3 py-1.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sand-100 text-[7px] font-extrabold text-ink-600">
                        {invoice.name.split(" ").map((word) => word[0]).join("")}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[8px] font-bold text-ink-900">{invoice.name}</p>
                        <p className="text-[6.5px] text-ink-400">{invoice.meta}</p>
                      </div>
                      <p className="text-[8px] font-extrabold text-ink-900 tabular">Rs {invoice.amount}</p>
                      <span className={`rounded-full px-1.5 py-0.5 text-[6.5px] font-extrabold ring-1 ring-inset ${toneClass[invoice.tone]}`}>
                        {invoice.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute -right-4 top-[96px] hidden animate-float-slow rounded-xl border border-line bg-white p-2.5 shadow-lift lg:block">
        <div className="flex items-center gap-2">
          <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-brand-600">
            <span className="absolute inset-0 animate-pulse-ring rounded-full bg-brand-300/40" />
            <Icon name="check" size={14} />
          </span>
          <div>
            <p className="text-[8.5px] font-extrabold text-ink-950">Payment verified</p>
            <p className="text-[7px] font-semibold text-ink-400">Rs 2,450 · Fonepay · Today</p>
          </div>
        </div>
      </div>

      <div className="absolute -left-5 bottom-[88px] hidden animate-float-slower rounded-xl border border-line bg-white p-2.5 shadow-lift lg:block">
        <p className="text-[7px] font-bold uppercase tracking-[0.1em] text-ink-400">Journal</p>
        <div className="mt-1 flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-50 text-brand-600">
            <Icon name="check" size={11} />
          </span>
          <div>
            <p className="text-[8.5px] font-extrabold text-ink-950">Balanced</p>
            <p className="text-[7px] font-semibold text-ink-400 tabular">Dr 2,450 = Cr 2,450</p>
          </div>
        </div>
      </div>
    </div>
  );
}
