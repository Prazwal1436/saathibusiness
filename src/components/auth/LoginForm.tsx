"use client";

import Link from "next/link";
import { Icon, LogoMark } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { SocialAuth } from "@/components/auth/SocialAuth";
import { loginAction } from "@/server/actions/auth";

const inputClass =
  "h-11 w-full rounded-xl border border-line bg-sand-50 px-3.5 text-[13px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

export function LoginForm({ next, error }: { next?: string; error?: string }) {
  return (
    <div className="w-full max-w-[400px]">
      <div className="mb-7 flex items-center gap-2.5">
        <LogoMark className="h-10 w-10" />
        <span className="flex flex-col leading-none">
          <span className="text-[17px] font-extrabold tracking-[-0.03em] text-ink-950">
            Saathi<span className="text-brand-600"> Business</span>
          </span>
          <span className="mt-1 font-np text-[9px] font-semibold tracking-[0.18em] text-ink-500">
            साथी बिजनेस
          </span>
        </span>
      </div>

      <h1 className="text-[27px] font-extrabold leading-tight tracking-[-0.035em] text-ink-950">
        Welcome back.
      </h1>
      <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
        Sign in to manage your businesses, team, plans and subscriptions.
      </p>

      <Link
        href="/login?next=%2Fmaster-admin"
        className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[10px] font-bold text-ink-500 transition-colors hover:border-ink-300 hover:text-ink-900"
      >
        <Icon name="shield" size={11} className="text-brand-600" />
        {next === "/master-admin"
          ? "Signing in to the master admin console"
          : "Platform admin? Open master admin sign-in"}
      </Link>

      {error && (
        <p
          role="alert"
          className="mt-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12px] font-semibold text-red-700"
        >
          <span aria-hidden="true" className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" />
          {error}
        </p>
      )}

      <SocialAuth next={next} />

      <ActionForm
        action={loginAction}
        submitLabel="Sign in"
        pendingLabel="Signing in…"
        className="mt-6 space-y-4"
        submitClassName="w-full !py-3"
      >
        {next && <input type="hidden" name="next" value={next} />}
        <label className="block">
          <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">Email</span>
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@business.com"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">Password</span>
          <input
            name="password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="••••••••"
            className={inputClass}
          />
        </label>
      </ActionForm>

      <div className="mt-6 flex items-center justify-between rounded-xl border border-line bg-white px-3.5 py-2.5 text-[10.5px] font-semibold text-ink-400">
        <span className="flex items-center gap-1.5">
          <Icon name="shield" size={12} className="text-brand-600" />
          Protected workspace
        </span>
        <Link href="/" className="font-bold text-brand-700 hover:text-brand-800">
          Back to site
        </Link>
      </div>
    </div>
  );
}
