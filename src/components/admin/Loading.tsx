export function PageSkeleton() {
  return (
    <div className="animate-pulse space-y-5" aria-hidden="true">
      <div className="h-8 w-56 rounded-lg bg-sand-200" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="h-28 rounded-2xl border border-line bg-white" />
        ))}
      </div>
      <div className="h-64 rounded-2xl border border-line bg-white" />
    </div>
  );
}

export function AdminLoading({ label = "Loading workspace…" }: { label?: string }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="flex items-center gap-2.5 rounded-full border border-line bg-white px-4 py-2.5 text-[11.5px] font-bold text-ink-500 shadow-soft">
        <span className="h-2 w-2 animate-ping rounded-full bg-brand-500" />
        {label}
      </div>
    </div>
  );
}
