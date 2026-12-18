"use client";

import Link from "next/link";
import { Icon, LogoMark } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { SocialAuth } from "@/components/auth/SocialAuth";
import { OPERATING_MODELS } from "@/lib/modules";
import { registerAction } from "@/server/actions/register";
import type { PlanDoc } from "@/lib/types";

const inputClass =
  "h-11 w-full rounded-xl border border-line bg-sand-50 px-3.5 text-[13px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

export function RegisterForm({
  plans,
  error,
}: {
  plans: PlanDoc[];
  error?: string;
}) {
  return (
    <div className="w-full max-w-[520px]">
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
        Create your business.
      </h1>
      <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
        Create your login account and your business workspace opens right away with a{" "}
        <span className="font-bold text-ink-800">7-day free trial</span> — no approval wait, no
        card. Pick a plan now or upgrade later.
      </p>

      {error && (
        <p
          role="alert"
          className="mt-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12px] font-semibold text-red-700"
        >
          <span aria-hidden="true" className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" />
          {error}
        </p>
      )}

      <SocialAuth next="/register" />

      <ActionForm
        action={registerAction}
        submitLabel="Start my 7-day trial"
        pendingLabel="Creating your workspace…"
        resetOnSuccess={false}
        className="mt-6 space-y-4"
        submitClassName="w-full !py-3"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">Your name</span>
            <input name="name" required minLength={2} autoComplete="name" placeholder="Sita Sharma" className={inputClass} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">Email</span>
            <input name="email" type="email" required autoComplete="email" placeholder="you@business.com" className={inputClass} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">Password</span>
            <input
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              className={inputClass}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">Business name</span>
            <input name="businessName" required minLength={2} autoComplete="organization" placeholder="Sita Kirana Store" className={inputClass} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">
              Phone <span className="font-medium text-ink-400">(optional)</span>
            </span>
            <input name="phone" autoComplete="tel" placeholder="98XXXXXXXX" className={inputClass} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">
              PAN / VAT number <span className="font-medium text-ink-400">(optional)</span>
            </span>
            <input name="pan" placeholder="123456789" className={inputClass} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">What do you do?</span>
            <select name="operatingModel" defaultValue="" className={inputClass}>
              <option value="" disabled>
                Select one
              </option>
              {OPERATING_MODELS.map((model) => (
                <option key={model.key} value={model.key}>
                  {model.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">Where are you starting from?</span>
            <select name="existingBusiness" defaultValue="" className={inputClass}>
              <option value="">Just starting — empty workspace</option>
              <option value="on">Already running — I have stock &amp; balances</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">
              Plan for your trial <span className="font-medium text-ink-400">(optional)</span>
            </span>
            <select name="planId" defaultValue="" className={inputClass}>
              <option value="">Not sure yet — pick a starter plan</option>
              {plans.map((plan) => (
                <option key={plan._id} value={plan._id}>
                  {plan.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">
              Address <span className="font-medium text-ink-400">(optional)</span>
            </span>
            <input name="address" autoComplete="street-address" placeholder="Birtamod, Jhapa" className={inputClass} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-[11.5px] font-bold text-ink-700">
              Anything we should know? <span className="font-medium text-ink-400">(optional)</span>
            </span>
            <textarea
              name="message"
              rows={3}
              placeholder="e.g. Around 800 SKUs, billing on a notebook, need VAT reports."
              className="w-full resize-none rounded-xl border border-line bg-sand-50 px-3.5 py-3 text-[13px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none"
            />
          </label>
        </div>
      </ActionForm>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white px-3.5 py-2.5 text-[10.5px] font-semibold text-ink-400">
        <span className="flex items-center gap-1.5">
          <Icon name="shield" size={12} className="text-brand-600" />
          Your business data stays separate from every other business
        </span>
        <span>
          Already have an account?{" "}
          <Link href="/login" className="font-bold text-brand-700 hover:text-brand-800">
            Sign in
          </Link>
        </span>
      </div>
    </div>
  );
}
