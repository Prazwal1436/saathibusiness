"use client";

import { useEffect, useState } from "react";
import { Icon, LogoMark } from "./Icons";

const links = [
  { href: "#features", label: "Features" },
  { href: "#product", label: "Product" },
  { href: "#industries", label: "Industries" },
  { href: "#security", label: "Security" },
  { href: "#faq", label: "FAQ" },
];

export function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <header className="sticky top-0 z-50">
      <div
        className={`transition-all duration-300 ${
          scrolled
            ? "border-b border-line/80 bg-sand-50/90 shadow-[0_1px_0_rgba(6,25,19,0.03)] backdrop-blur-xl"
            : "border-b border-transparent bg-transparent"
        }`}
      >
        <div className="shell flex h-[72px] items-center justify-between gap-6">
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
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-full px-3.5 py-2 text-[13.5px] font-semibold text-ink-700 transition-colors hover:bg-white/80 hover:text-ink-950"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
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
              type="button"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label={open ? "Close menu" : "Open menu"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-ink-900 transition-colors hover:bg-sand-100 lg:hidden"
            >
              <Icon name={open ? "close" : "menu"} size={19} />
            </button>
          </div>
        </div>
      </div>

      {open && (
        <div
          id="mobile-nav"
          className="absolute inset-x-0 top-full border-b border-line bg-sand-50 px-5 pb-7 pt-3 shadow-lift lg:hidden"
        >
          <nav aria-label="Mobile" className="flex flex-col">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="border-b border-line/70 py-4 text-lg font-semibold text-ink-900"
              >
                {link.label}
              </a>
            ))}
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <a
                href="/login"
                onClick={() => setOpen(false)}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-line bg-white px-5 py-3.5 text-sm font-bold text-ink-900"
              >
                Sign in
              </a>
              <a
                href="/register"
                onClick={() => setOpen(false)}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-ink-950 px-5 py-3.5 text-sm font-bold text-white"
              >
                Create business
                <Icon name="arrow-right" size={16} />
              </a>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
