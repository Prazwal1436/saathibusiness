import Link from "next/link";
import { Icon, LogoMark } from "@/components/Icons";
import type { SessionUser } from "@/server/session";
import { logoutAction } from "@/server/actions/auth";
import { AdminNav, type NavItem } from "./AdminNav";

export function AdminShell({
  user,
  nav,
  children,
  homeHref,
  workspaceLabel,
  workspaceMeta,
  backHref,
  backLabel,
  localeSwitcher,
  dateLabel,
}: {
  user: SessionUser;
  nav: NavItem[];
  children: React.ReactNode;
  homeHref: string;
  workspaceLabel: string;
  workspaceMeta: string;
  backHref?: string;
  backLabel?: string;
  localeSwitcher?: React.ReactNode;
  dateLabel?: string;
}) {
  const roleLabel =
    user.role === "master_admin"
      ? "Platform admin"
      : user.role === "business_admin"
        ? "Business admin"
        : "Team member";

  return (
    <div className="min-h-screen bg-sand-50 lg:flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ink-950 focus:px-3 focus:py-2 focus:text-[11px] focus:font-bold focus:text-white"
      >
        Skip to content
      </a>
      <aside className="hidden w-[248px] shrink-0 flex-col overflow-hidden bg-ink-950 px-4 py-6 text-white lg:sticky lg:top-0 lg:flex lg:h-screen">
        <div className="flex min-h-0 flex-1 flex-col">
          <Link href={homeHref} className="flex shrink-0 items-center gap-2.5 px-2">
            <LogoMark className="h-9 w-9" />
            <span className="flex flex-col leading-none">
              <span className="text-[14px] font-extrabold tracking-[-0.03em]">
                Saathi<span className="text-brand-300"> Business</span>
              </span>
              <span className="mt-1 font-np text-[8px] font-semibold tracking-[0.16em] text-white/40">
                साथी बिजनेस
              </span>
            </span>
          </Link>

          <div className="mt-6 shrink-0 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5">
            <p className="text-[8px] font-extrabold uppercase tracking-[0.14em] text-white/35">
              Workspace
            </p>
            <p className="mt-1 truncate text-[12px] font-bold text-white">
              {workspaceLabel}
            </p>
            <p className="mt-0.5 truncate text-[9.5px] font-semibold text-white/40">
              {workspaceMeta}
            </p>
          </div>

          <div className="mt-6 flex min-h-0 flex-1 flex-col">
            <p className="mb-2 shrink-0 px-3 text-[8px] font-extrabold uppercase tracking-[0.16em] text-white/30">
              Manage
            </p>
            <div className="min-h-0 flex-1 overflow-y-auto pr-1 [scrollbar-color:rgba(255,255,255,0.25)_transparent] [scrollbar-width:thin]">
              <AdminNav items={nav} />
            </div>
          </div>
        </div>

        <div className="mt-4 shrink-0 border-t border-white/10 pt-4">
          <div className="flex items-center gap-2.5 px-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-500/20 text-[10px] font-extrabold text-brand-200">
              {user.name
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0]?.toUpperCase())
                .join("")}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11.5px] font-bold">{user.name}</p>
              <p className="truncate text-[9px] text-white/40">{roleLabel}</p>
            </div>
          </div>
          <form action={logoutAction} className="mt-3 px-1">
            <button
              type="submit"
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[11px] font-bold text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <Icon name="arrow-swap" size={13} />
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-40 border-b border-line bg-sand-50/90 backdrop-blur-xl">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6 lg:h-16 lg:px-8">
            <Link href={homeHref} className="flex items-center gap-2 lg:hidden">
              <LogoMark className="h-7 w-7" />
              <span className="text-[12.5px] font-extrabold tracking-[-0.02em] text-ink-950">
                Saathi<span className="text-brand-600"> Business</span>
              </span>
            </Link>

            {backHref && (
              <Link
                href={backHref}
                className="hidden items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[10.5px] font-bold text-ink-500 transition-colors hover:text-ink-900 sm:flex"
              >
                <Icon name="arrow-right" size={11} className="rotate-180" />
                {backLabel ?? "Back"}
              </Link>
            )}

            <div className="ml-auto flex items-center gap-2">
              {dateLabel && (
                <span className="hidden items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[10px] font-bold text-ink-500 xl:flex">
                  <Icon name="calendar" size={11} className="text-brand-600" />
                  {dateLabel}
                </span>
              )}
              <span className="hidden items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[10px] font-bold text-ink-500 sm:flex">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                {workspaceLabel}
              </span>
              {localeSwitcher}
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-950 text-[10px] font-extrabold text-white">
                {user.name
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((part) => part[0]?.toUpperCase())
                  .join("")}
              </span>
              <form action={logoutAction} className="lg:hidden">
                <button
                  type="submit"
                  aria-label="Sign out"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-white text-ink-500"
                >
                  <Icon name="arrow-swap" size={13} />
                </button>
              </form>
            </div>
          </div>

          <div className="overflow-x-auto border-t border-line/70 px-4 py-2.5 sm:px-6 lg:hidden">
            <AdminNav items={nav} orientation="horizontal" />
          </div>
        </header>

        <div id="main-content" className="px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</div>
      </div>
    </div>
  );
}
