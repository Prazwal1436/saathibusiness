"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon, LogoMark, type IconName } from "./Icons";

type NavLink = {
  href: string;
  label: string;
  icon: IconName;
  hint: string;
};

const links: NavLink[] = [
  { href: "#features", label: "Features", icon: "layers", hint: "One connected system" },
  { href: "#product", label: "Product", icon: "play", hint: "See the screens in action" },
  { href: "#industries", label: "Industries", icon: "store", hint: "Made for how you work" },
  { href: "#security", label: "Security", icon: "shield", hint: "Trust & control" },
  { href: "#faq", label: "FAQ", icon: "book", hint: "Straight answers" },
];

export function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  const progressRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const pendingHashRef = useRef<string | null>(null);

  const openMenu = useCallback(() => {
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : triggerRef.current;
    setOpen(true);
  }, []);

  const closeMenu = useCallback(() => {
    const opener = openerRef.current;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    setOpen(false);
  }, []);

  const handleDrawerLink = useCallback(
    (href: string) => {
      setActive(href);
      pendingHashRef.current = href;
      closeMenu();
    },
    [closeMenu],
  );

  /* Header state, reading progress and scrollspy in one throttled listener. */
  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;
      const scrollY = window.scrollY;
      setScrolled(scrollY > 12);

      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (progressRef.current) {
        progressRef.current.style.transform = `scaleX(${max > 0 ? Math.min(scrollY / max, 1) : 0})`;
      }

      let current: string | null = null;
      for (const link of links) {
        const section = document.getElementById(link.href.slice(1));
        if (section && section.getBoundingClientRect().top <= 140) current = link.href;
      }
      setActive(current);
    };

    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  /* Lock page scroll behind the drawer without shifting the layout. */
  useEffect(() => {
    if (!open) return;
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
  }, [open]);

  /* Focus the drawer, keep Tab inside it, close on Escape. */
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;

    const focusTimer = window.setTimeout(() => {
      closeRef.current?.focus({ preventScroll: true });
    }, 80);

    const getFocusable = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu();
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
  }, [open, closeMenu]);

  /* Close the drawer when the desktop layout takes over. */
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const onChange = (event: MediaQueryListEvent) => {
      if (!event.matches) return;
      (document.activeElement as HTMLElement | null)?.blur();
      setOpen(false);
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  /* Run the pending anchor scroll once the scroll lock is released. */
  useEffect(() => {
    if (open) return;
    const hash = pendingHashRef.current;
    if (!hash) return;
    pendingHashRef.current = null;

    const frame = window.requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(hash);
      if (!target) return;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      window.history.pushState(null, "", hash);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  return (
    <header id="top" className="sticky top-0 z-50">
      <div
        className={`relative transition-[background-color,border-color,box-shadow] duration-300 ${
          scrolled
            ? "border-b border-line/80 bg-sand-50/90 shadow-[0_1px_0_rgba(6,25,19,0.03)] backdrop-blur-xl"
            : "border-b border-transparent bg-transparent"
        }`}
      >
        <div className="shell flex h-[72px] items-center justify-between gap-4 sm:gap-6">
          <a
            href="#top"
            className="group flex shrink-0 items-center gap-2.5"
            aria-label="Saathi Business home"
          >
            <LogoMark className="h-9 w-9 transition-transform duration-300 group-hover:-rotate-3" />
            <span className="flex flex-col leading-none">
              <span className="text-[17px] font-extrabold tracking-[-0.03em] text-ink-950">
                Saathi<span className="text-brand-600"> Business</span>
              </span>
              <span className="mt-1 font-np text-[10px] font-semibold tracking-[0.18em] text-ink-500">
                साथी बिजनेस
              </span>
            </span>
          </a>

          <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
            {links.map((link) => {
              const isActive = active === link.href;
              return (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setActive(link.href)}
                  aria-current={isActive ? "true" : undefined}
                  className={`rounded-full px-3.5 py-2 text-[13.5px] font-semibold transition-all ${
                    isActive
                      ? "bg-white text-ink-950 shadow-soft ring-1 ring-line/70"
                      : "text-ink-700 hover:bg-white/70 hover:text-ink-950"
                  }`}
                >
                  {link.label}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <a
              href="/login"
              className="hidden items-center gap-2 rounded-full border border-line bg-white px-4 py-2.5 text-[13px] font-bold text-ink-800 shadow-soft transition-colors hover:border-ink-300 sm:inline-flex"
            >
              Sign in
            </a>
            <a
              href="/register"
              className="hidden items-center gap-2 rounded-full bg-ink-950 px-5 py-2.5 text-[13.5px] font-bold text-white shadow-soft transition-all hover:-translate-y-0.5 hover:bg-ink-800 sm:inline-flex"
            >
              Create your business
              <Icon name="arrow-up-right" size={15} />
            </a>
            <button
              ref={triggerRef}
              type="button"
              onClick={openMenu}
              aria-expanded={open}
              aria-controls="site-menu"
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-ink-900 shadow-soft transition-colors hover:bg-sand-100 lg:hidden"
            >
              <Icon name="menu" size={19} />
            </button>
          </div>
        </div>

        <span
          ref={progressRef}
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[2px] origin-left bg-gradient-to-r from-brand-500 via-brand-400 to-gold-400 will-change-transform"
          style={{ transform: "scaleX(0)" }}
        />
      </div>

      {/* ── Side navigation drawer ─────────────────────────────── */}
      <div
        id="site-menu"
        inert={!open}
        className={`fixed inset-0 z-[60] lg:hidden ${open ? "pointer-events-auto" : "pointer-events-none"}`}
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close navigation menu"
          onClick={closeMenu}
          className={`absolute inset-0 h-full w-full cursor-default bg-ink-950/40 backdrop-blur-[2px] transition-opacity duration-300 ${
            open ? "opacity-100" : "opacity-0"
          }`}
        />

        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
          className={`absolute inset-y-0 right-0 flex h-dvh w-[min(89vw,23rem)] flex-col overflow-hidden rounded-l-[28px] border-l border-line/80 bg-sand-50 shadow-[-24px_0_80px_-32px_rgba(6,25,19,0.45)] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            open ? "translate-x-0" : "translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between gap-4 px-5 pb-4 pt-5">
            <a
              href="#top"
              onClick={(event) => {
                event.preventDefault();
                handleDrawerLink("#top");
              }}
              className="flex items-center gap-2.5"
              aria-label="Saathi Business home"
            >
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
            <button
              ref={closeRef}
              type="button"
              onClick={closeMenu}
              aria-label="Close navigation menu"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-white text-ink-700 shadow-soft transition-all duration-300 hover:rotate-90 hover:border-ink-300 hover:text-ink-950"
            >
              <Icon name="close" size={18} />
            </button>
          </div>

          <div aria-hidden="true" className="mx-5 h-px bg-line" />

          <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-3">
            <nav aria-label="Side navigation">
              <p className="px-2 pb-2 text-[9px] font-extrabold uppercase tracking-[0.18em] text-ink-400">
                Navigate
              </p>
              {links.map((link, index) => {
                const isActive = active === link.href;
                return (
                  <div
                    key={link.href}
                    style={{ transitionDelay: open ? `${120 + index * 45}ms` : "0ms" }}
                    className={`transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      open ? "translate-x-0 opacity-100" : "translate-x-6 opacity-0"
                    }`}
                  >
                    <a
                      href={link.href}
                      onClick={(event) => {
                        event.preventDefault();
                        handleDrawerLink(link.href);
                      }}
                      aria-current={isActive ? "true" : undefined}
                      className={`group flex items-center gap-3 rounded-2xl px-2.5 py-2.5 transition-colors ${
                        isActive ? "bg-brand-50" : "hover:bg-white"
                      }`}
                    >
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                          isActive
                            ? "bg-brand-600 text-white shadow-soft"
                            : "bg-white text-brand-700 ring-1 ring-line group-hover:bg-brand-600 group-hover:text-white group-hover:ring-brand-600"
                        }`}
                      >
                        <Icon name={link.icon} size={17} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block text-[14px] font-bold ${
                            isActive ? "text-brand-800" : "text-ink-900"
                          }`}
                        >
                          {link.label}
                        </span>
                        <span className="block truncate text-[10.5px] font-medium text-ink-400">
                          {link.hint}
                        </span>
                      </span>
                      <Icon
                        name="arrow-right"
                        size={14}
                        className={`shrink-0 transition-all ${
                          isActive
                            ? "text-brand-600"
                            : "text-ink-300 group-hover:translate-x-0.5 group-hover:text-brand-600"
                        }`}
                      />
                    </a>
                  </div>
                );
              })}
            </nav>

            <div
              className={`mt-4 transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                open ? "translate-y-0 opacity-100 delay-[360ms]" : "translate-y-3 opacity-0"
              }`}
            >
              <div className="relative overflow-hidden rounded-2xl bg-ink-950 px-4 py-3.5 text-white">
                <div aria-hidden="true" className="grid-lines absolute inset-0 opacity-60" />
                <div
                  aria-hidden="true"
                  className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-brand-500/25 blur-2xl"
                />
                <div className="relative">
                  <p className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.16em] text-brand-300">
                    <Icon name="leaf" size={11} /> Nepal-first
                  </p>
                  <p className="mt-1.5 text-[12.5px] font-bold leading-snug">
                    Built in Nepal for Nepali businesses.
                  </p>
                  <p className="mt-1 text-[10px] font-medium text-white/45">
                    NPR · BS &amp; AD dates · Kathmandu time
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-line bg-white/60 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
            <div className="grid gap-2">
              <a
                href="/register"
                onClick={closeMenu}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink-950 px-5 py-3.5 text-[13.5px] font-extrabold text-white shadow-soft transition-colors hover:bg-ink-800"
              >
                Create your business
                <Icon name="arrow-right" size={15} />
              </a>
              <a
                href="/login"
                onClick={closeMenu}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-white px-5 py-3.5 text-[13.5px] font-bold text-ink-900 transition-colors hover:border-ink-300"
              >
                <Icon name="lock" size={14} className="text-brand-600" />
                Sign in
              </a>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[9.5px] font-semibold text-ink-400">
              <a
                href="mailto:hello@saathibusiness.com"
                className="flex items-center gap-1 transition-colors hover:text-brand-700"
              >
                <Icon name="mail" size={10} /> hello@saathibusiness.com
              </a>
              <span className="flex items-center gap-1">
                <Icon name="globe" size={10} /> Birtamod, Jhapa
              </span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
