import { Icon, type IconName } from "@/components/Icons";

const tones = {
  brand: "bg-brand-50 text-brand-700 ring-brand-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  red: "bg-red-50 text-red-600 ring-red-200",
  sky: "bg-sky-50 text-sky-700 ring-sky-200",
  neutral: "bg-sand-100 text-ink-500 ring-line",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
} as const;

export type BadgeTone = keyof typeof tones;

export function Badge({
  children,
  tone = "neutral",
  dot = false,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  dot?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-extrabold ring-1 ring-inset ${tones[tone]}`}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function statusBadge(status: string) {
  const map: Record<string, { tone: BadgeTone; label: string }> = {
    active: { tone: "brand", label: "Active" },
    trialing: { tone: "sky", label: "Trialing" },
    past_due: { tone: "amber", label: "Past due" },
    cancelled: { tone: "red", label: "Cancelled" },
    suspended: { tone: "amber", label: "Suspended" },
    disabled: { tone: "red", label: "Disabled" },
    archived: { tone: "neutral", label: "Archived" },
  };
  const entry = map[status] ?? { tone: "neutral" as BadgeTone, label: status };
  return <Badge tone={entry.tone} dot>{entry.label}</Badge>;
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "brand",
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: IconName;
  tone?: "brand" | "gold" | "sky" | "violet";
}) {
  const toneClass = {
    brand: "bg-brand-50 text-brand-700",
    gold: "bg-amber-50 text-amber-700",
    sky: "bg-sky-50 text-sky-700",
    violet: "bg-violet-50 text-violet-700",
  }[tone];

  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-card sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
          {label}
        </p>
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${toneClass}`}>
          <Icon name={icon} size={15} />
        </span>
      </div>
      <p className="mt-3 text-[26px] font-extrabold leading-none tracking-[-0.03em] text-ink-950 tabular">
        {value}
      </p>
      {hint && <p className="mt-1.5 text-[10.5px] font-semibold text-ink-400">{hint}</p>}
    </div>
  );
}

export function EmptyState({
  icon = "layers",
  title,
  body,
}: {
  icon?: IconName;
  title: string;
  body: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-sand-300 bg-sand-50 px-6 py-10 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-ink-300 ring-1 ring-line">
        <Icon name={icon} size={20} />
      </span>
      <p className="mt-3 text-[13.5px] font-bold text-ink-800">{title}</p>
      <p className="mt-1 max-w-sm text-[11.5px] leading-relaxed text-ink-400">{body}</p>
    </div>
  );
}

export function SectionCard({
  title,
  description,
  action,
  children,
  className = "",
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-line bg-white shadow-card ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
        <div>
          <h2 className="text-[14px] font-extrabold tracking-[-0.01em] text-ink-950">
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 text-[11px] leading-relaxed text-ink-400">{description}</p>
          )}
        </div>
        {action}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}
