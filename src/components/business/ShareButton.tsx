"use client";

import { useState } from "react";

/** Shares the invoice link, or copies it when the share sheet is unavailable. */
export function ShareButton() {
  const [copied, setCopied] = useState(false);

  async function share(): Promise<void> {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Invoice", url });
        return;
      } catch {
        // User dismissed the sheet; fall through to copying.
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-[11px] font-bold text-ink-700 shadow-soft hover:border-ink-300 hover:text-ink-950 print:hidden"
    >
      {copied ? "Link copied" : "Share"}
    </button>
  );
}
