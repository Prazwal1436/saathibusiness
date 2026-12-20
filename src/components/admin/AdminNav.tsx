"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/Icons";

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  exact?: boolean;
};

export function AdminNav({
  items,
  orientation = "vertical",
  compact = false,
  onNavigate,
}: {
  items: NavItem[];
  orientation?: "vertical" | "horizontal";
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  const firstRun = useRef(true);

  /* Keep the current page visible inside the long sidebar list. */
  useEffect(() => {
    const container = navRef.current;
    if (!container || orientation !== "vertical") return;
    const active = container.querySelector<HTMLElement>('[aria-current="page"]');
    if (!active) return;

    const containerRect = container.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    const top =
      container.scrollTop +
      (activeRect.top - containerRect.top) -
      container.clientHeight / 2 +
      activeRect.height / 2;

    container.scrollTo({
      top: Math.max(0, top),
      behavior: firstRun.current ? "auto" : "smooth",
    });
    firstRun.current = false;
  }, [pathname, orientation]);

  return (
    <nav
      ref={navRef}
      aria-label="Workspace"
      className={
        orientation === "vertical"
          ? `flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pr-1 [scrollbar-color:rgba(255,255,255,0.22)_transparent] [scrollbar-width:thin] ${
              compact ? "items-center" : ""
            }`
          : "scrollbar-none flex gap-1.5 overflow-x-auto"
      }
    >
      {items.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            aria-label={compact ? item.label : undefined}
            title={compact ? item.label : undefined}
            className={
              orientation === "horizontal"
                ? `inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-[12px] font-bold transition-colors ${
                    active
                      ? "border-ink-950 bg-ink-950 text-white"
                      : "border-line bg-white text-ink-600 hover:border-ink-300"
                  }`
                : compact
                  ? `group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all duration-200 ${
                      active
                        ? "bg-brand-500/20 text-brand-100 shadow-[inset_0_0_0_1px_rgba(114,211,167,0.25)]"
                        : "text-white/45 hover:bg-white/[0.08] hover:text-white"
                    }`
                  : `group flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[12.5px] font-bold transition-colors ${
                      active
                        ? "bg-brand-500/15 text-brand-100"
                        : "text-white/55 hover:bg-white/[0.06] hover:text-white"
                    }`
            }
          >
            <Icon name={item.icon} size={compact ? 16 : 15} className="shrink-0" />
            {orientation === "vertical" && !compact && <span className="truncate">{item.label}</span>}
            {compact && active && (
              <span
                aria-hidden="true"
                className="absolute -left-2 h-5 w-1 rounded-full bg-brand-400"
              />
            )}
          </Link>
        );
      })}
    </nav>
  );
}
