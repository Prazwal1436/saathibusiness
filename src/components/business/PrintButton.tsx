"use client";

export function PrintButton({ label = "Print / save PDF" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-[11px] font-bold text-ink-700 shadow-soft hover:border-ink-300 hover:text-ink-950 print:hidden"
    >
      {label}
    </button>
  );
}
