"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, LogoMark } from "@/components/Icons";
import type { SessionUser } from "@/server/session";
import { logoutAction } from "@/server/actions/auth";
import { AdminNav, type NavItem } from "./AdminNav";

type SidebarMode = "expanded" | "rail" | "closed";

const SIDEBAR_STORAGE_KEY = "saathi.business.sidebar";

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function NavSearch({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative">
      <Icon
        name="search"
        size={13}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/30"
      />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Find a module…"
        aria-label="Search navigation"
        autoComplete="off"
        className="w-full rounded-lg border border-white/10 bg-white/[0.06] py-2 pl-8 pr-8 text-[11.5px] font-semibold text-white outline-none transition-colors placeholder:text-white/30 focus:border-brand-400/50 focus:bg-white/[0.09] [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-white/35 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Icon name="close" size={10} />
        </button>
      )}
    </div>
  );
}

function WorkspaceCard({ label, meta }: { label: string; meta: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5">
      <p className="text-[8px] font-extrabold uppercase tracking-[0.14em] text-white/35">
        Workspace
      </p>
      <p className="mt-1 truncate text-[12px] font-bold text-white">{label}</p>
      <p className="mt-0.5 truncate text-[9.5px] font-semibold text-white/40">{meta}</p>
    </div>
  );
}

function NoResults({ onClear }: { onClear: () => void }) {
  return (
    <div className="rounded-xl border border-dashed border-white/15 px-3 py-6 text-center">
      <p className="text-[11px] font-bold text-white/60">No modules found</p>
      <button
        type="button"
        onClick={onClear}
        className="mt-1.5 text-[10px] font-bold text-brand-300 transition-colors hover:text-brand-200"
      >
        Clear search
      </button>
    </div>
  );
}

function SidebarUser({
  user,
  roleLabel,
  compact = false,
}: {
  user: SessionUser;
  roleLabel: string;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div className="flex flex-col items-center gap-2">
        <span
          title={user.name}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-500/20 text-[10px] font-extrabold text-brand-200"
        >
          {initialsOf(user.name)}
        </span>
        <form action={logoutAction}>
          <button
            type="submit"
            aria-label="Sign out"
            title="Sign out"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-white/40 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <Icon name="arrow-swap" size={13} />
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 px-2">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-[10px] font-extrabold text-brand-200">
        {initialsOf(user.name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11.5px] font-bold">{user.name}</p>
        <p className="truncate text-[9px] text-white/40">{roleLabel}</p>
      </div>
      <form action={logoutAction}>
        <button
          type="submit"
          aria-label="Sign out"
          title="Sign out"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-white/35 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          <Icon name="arrow-swap" size={13} />
        </button>
      </form>
    </div>
  );
}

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
  collapsible = false,
}: {
  user: SessionUser;
  nav: NavItem[];
  children: ReactNode;
  homeHref: string;
  workspaceLabel: string;
  workspaceMeta: string;
  backHref?: string;
  backLabel?: string;
  localeSwitcher?: ReactNode;
  dateLabel?: string;
  collapsible?: boolean;
}) {
  const [mode, setMode] = useState<SidebarMode>("expanded");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [animateWidth, setAnimateWidth] = useState(false);

  const lastOpenMode = useRef<Exclude<SidebarMode, "closed">>("expanded");
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  const mobilePanelRef = useRef<HTMLElement>(null);

  const compact = collapsible && mode === "rail";
  const filteredNav = query.trim()
    ? nav.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()))
    : nav;
  const visibleNav = compact ? nav : filteredNav;

  const roleLabel =
    user.role === "master_admin"
      ? "Platform admin"
      : user.role === "business_admin"
        ? "Business admin"
        : "Team member";

  /* Restore the desktop sidebar preference without animating on first paint. */
  useEffect(() => {
    if (!collapsible) return;
    const stored = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (stored !== "expanded" && stored !== "rail" && stored !== "closed") return;
    const frame = window.requestAnimationFrame(() => {
      setMode(stored);
      if (stored !== "closed") lastOpenMode.current = stored;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [collapsible]);

  const changeMode = useCallback((next: SidebarMode) => {
    if (next !== "closed") lastOpenMode.current = next;
    setAnimateWidth(true);
    setMode(next);
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next);
  }, []);

  const openMobile = useCallback(() => setMobileOpen(true), []);

  const closeMobile = useCallback(() => {
    mobileTriggerRef.current?.focus({ preventScroll: true });
    setMobileOpen(false);
  }, []);

  /* Close the drawer when the user navigates with browser history. */
  useEffect(() => {
    const onPopState = () => setMobileOpen(false);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  /* The drawer is mobile-only. */
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileOpen(false);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  /* Lock the page behind the drawer without shifting it. */
  useEffect(() => {
    if (!mobileOpen) return;
    const body = document.body;
    const html = document.documentElement;
    const scrollbar = window.innerWidth - html.clientWidth;
    const previous = {
      bodyOverflow: body.style.overflow,
      bodyPadding: body.style.paddingRight,
      htmlOverflow: html.style.overflow,
    };

    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;

    return () => {
      html.style.overflow = previous.htmlOverflow;
      body.style.overflow = previous.bodyOverflow;
      body.style.paddingRight = previous.bodyPadding;
    };
  }, [mobileOpen]);

  /* Focus trap and Escape for the drawer. */
  useEffect(() => {
    if (!mobileOpen) return;
    const panel = mobilePanelRef.current;
    if (!panel) return;

    const focusTimer = window.setTimeout(() => {
      mobileCloseRef.current?.focus({ preventScroll: true });
    }, 80);

    const getFocusable = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMobile();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = getFocusable();
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen, closeMobile]);

  const sidebarControl =
    "flex h-7 w-7 items-center justify-center rounded-lg text-white/40 transition-colors hover:bg-white/[0.08] hover:text-white";

  const desktopWidth = !collapsible
    ? "w-[248px]"
    : mode === "closed"
      ? "w-0"
      : mode === "rail"
        ? "w-[84px]"
        : "w-[264px]";

  return (
    <div className="min-h-screen bg-sand-50 lg:flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ink-950 focus:px-3 focus:py-2 focus:text-[11px] focus:font-bold focus:text-white"
      >
        Skip to content
      </a>

      {/* ── Desktop sidebar ───────────────────────────────────── */}
      <aside
        aria-label="Workspace sidebar"
        inert={collapsible && mode === "closed"}
        className={`sticky top-0 z-30 hidden h-screen shrink-0 flex-col overflow-hidden bg-ink-950 text-white lg:flex ${desktopWidth} ${
          animateWidth
            ? "transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            : ""
        } ${collapsible && mode === "closed" ? "" : "border-r border-white/5"}`}
      >
        <div
          className={`flex h-full min-h-0 flex-col ${
            compact ? "w-[84px] items-center px-2 py-5" : collapsible ? "w-[264px] px-4 py-6" : "px-4 py-6"
          }`}
        >
          {compact ? (
            <>
              <Link
                href={homeHref}
                aria-label="Saathi Business home"
                className="flex h-10 w-10 items-center justify-center"
              >
                <LogoMark className="h-8 w-8" />
              </Link>
              <div className="mt-3 flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => changeMode("expanded")}
                  aria-label="Expand sidebar"
                  title="Expand sidebar"
                  className={sidebarControl}
                >
                  <Icon name="chevron-down" size={14} className="-rotate-90" />
                </button>
                <button
                  type="button"
                  onClick={() => changeMode("closed")}
                  aria-label="Hide sidebar"
                  title="Hide sidebar"
                  className={sidebarControl}
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <Link href={homeHref} className="flex min-w-0 items-center gap-2.5">
                <LogoMark className="h-9 w-9 shrink-0" />
                <span className="flex min-w-0 flex-col leading-none">
                  <span className="truncate text-[14px] font-extrabold tracking-[-0.03em]">
                    Saathi<span className="text-brand-300"> Business</span>
                  </span>
                  <span className="mt-1 truncate font-np text-[8px] font-semibold tracking-[0.16em] text-white/40">
                    साथी बिजनेस
                  </span>
                </span>
              </Link>
              {collapsible && (
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => changeMode("rail")}
                    aria-label="Collapse sidebar to icons"
                    title="Collapse to icons"
                    className={sidebarControl}
                  >
                    <Icon name="chevron-down" size={14} className="rotate-90" />
                  </button>
                  <button
                    type="button"
                    onClick={() => changeMode("closed")}
                    aria-label="Hide sidebar"
                    title="Hide sidebar"
                    className={sidebarControl}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              )}
            </div>
          )}

          {compact ? (
            <div className="mt-5 flex flex-col items-center">
              <span
                title={workspaceLabel}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-brand-200"
              >
                <Icon name="store" size={16} />
              </span>
            </div>
          ) : (
            <div className="mt-6 shrink-0">
              <WorkspaceCard label={workspaceLabel} meta={workspaceMeta} />
            </div>
          )}

          {collapsible && !compact && (
            <div className="mt-4 shrink-0">
              <NavSearch id="sidebar-search" value={query} onChange={setQuery} />
            </div>
          )}

          <div className={`flex min-h-0 flex-1 flex-col ${compact ? "mt-4 w-full items-center" : "mt-4"}`}>
            {!compact && (
              <p className="mb-2 shrink-0 px-3 text-[8px] font-extrabold uppercase tracking-[0.16em] text-white/30">
                Manage
              </p>
            )}
            {visibleNav.length ? (
              <AdminNav items={visibleNav} compact={compact} onNavigate={() => setQuery("")} />
            ) : (
              <NoResults onClear={() => setQuery("")} />
            )}
          </div>

          <div className={`mt-3 shrink-0 border-t border-white/10 pt-3 ${compact ? "flex justify-center" : ""}`}>
            <SidebarUser user={user} roleLabel={roleLabel} compact={compact} />
          </div>
        </div>
      </aside>

      {/* ── Mobile drawer ─────────────────────────────────────── */}
      {collapsible && (
        <div
          id="business-mobile-nav"
          inert={!mobileOpen}
          className={`fixed inset-0 z-[70] lg:hidden ${
            mobileOpen ? "pointer-events-auto" : "pointer-events-none"
          }`}
        >
          <button
            type="button"
            tabIndex={-1}
            aria-label="Close navigation menu"
            onClick={closeMobile}
            className={`absolute inset-0 h-full w-full cursor-default bg-ink-950/45 backdrop-blur-[2px] transition-opacity duration-300 ${
              mobileOpen ? "opacity-100" : "opacity-0"
            }`}
          />
          <aside
            ref={mobilePanelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Workspace navigation"
            className={`absolute inset-y-0 left-0 flex h-dvh w-[min(87vw,19.5rem)] flex-col overflow-hidden bg-ink-950 text-white shadow-[24px_0_80px_-32px_rgba(6,25,19,0.6)] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              mobileOpen ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            <div className="flex h-full min-h-0 flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-5">
              <div className="flex items-center justify-between gap-3">
                <Link
                  href={homeHref}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2.5"
                >
                  <LogoMark className="h-8 w-8" />
                  <span className="text-[13px] font-extrabold tracking-[-0.02em]">
                    Saathi<span className="text-brand-300"> Business</span>
                  </span>
                </Link>
                <button
                  ref={mobileCloseRef}
                  type="button"
                  onClick={closeMobile}
                  aria-label="Close navigation menu"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Icon name="close" size={15} />
                </button>
              </div>

              <div className="mt-4">
                <WorkspaceCard label={workspaceLabel} meta={workspaceMeta} />
              </div>

              <div className="mt-3">
                <NavSearch id="mobile-sidebar-search" value={query} onChange={setQuery} />
              </div>

              <div className="mt-3 flex min-h-0 flex-1 flex-col">
                {filteredNav.length ? (
                  <AdminNav items={filteredNav} onNavigate={() => setMobileOpen(false)} />
                ) : (
                  <NoResults onClear={() => setQuery("")} />
                )}
              </div>

              {backHref && (
                <Link
                  href={backHref}
                  onClick={() => setMobileOpen(false)}
                  className="mt-3 flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-[11px] font-bold text-white/50 transition-colors hover:border-white/20 hover:text-white"
                >
                  <Icon name="arrow-right" size={12} className="rotate-180" />
                  {backLabel ?? "Back"}
                </Link>
              )}

              <div className="mt-3 border-t border-white/10 pt-3">
                <SidebarUser user={user} roleLabel={roleLabel} />
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ── Content column ────────────────────────────────────── */}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-40 border-b border-line bg-sand-50/90 backdrop-blur-xl">
          <div className="flex h-14 items-center gap-2.5 px-4 sm:px-6 lg:h-16 lg:gap-3 lg:px-8">
            {collapsible && mode === "closed" && (
              <button
                type="button"
                onClick={() => changeMode(lastOpenMode.current)}
                aria-label="Show navigation sidebar"
                title="Show navigation sidebar"
                className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-white text-ink-500 transition-colors hover:text-ink-950 lg:flex"
              >
                <Icon name="menu" size={14} />
              </button>
            )}

            {collapsible && (
              <button
                ref={mobileTriggerRef}
                type="button"
                onClick={openMobile}
                aria-expanded={mobileOpen}
                aria-controls="business-mobile-nav"
                aria-label="Open navigation menu"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-white text-ink-600 transition-colors hover:text-ink-950 lg:hidden"
              >
                <Icon name="menu" size={15} />
              </button>
            )}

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
                {initialsOf(user.name)}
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

          {!collapsible && (
            <div className="overflow-x-auto border-t border-line/70 px-4 py-2.5 sm:px-6 lg:hidden">
              <AdminNav items={nav} orientation="horizontal" />
            </div>
          )}
        </header>

        <div id="main-content" className="px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </div>
      </div>
    </div>
  );
}
