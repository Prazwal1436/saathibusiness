"use client";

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
}: {
  items: NavItem[];
  orientation?: "vertical" | "horizontal";
}) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Admin"
      className={
        orientation === "vertical"
          ? "flex flex-col gap-0.5"
          : "flex gap-1.5 overflow-x-auto scrollbar-none"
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
            aria-current={active ? "page" : undefined}
            className={
              orientation === "vertical"
                ? `flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[12.5px] font-bold transition-colors ${
                    active
                      ? "bg-brand-500/15 text-brand-100"
                      : "text-white/55 hover:bg-white/[0.06] hover:text-white"
                  }`
                : `inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-[12px] font-bold transition-colors ${
                    active
                      ? "border-ink-950 bg-ink-950 text-white"
                      : "border-line bg-white text-ink-600 hover:border-ink-300"
                  }`
            }
          >
            <Icon name={item.icon} size={15} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
