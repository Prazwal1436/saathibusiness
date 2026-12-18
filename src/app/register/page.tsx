import { Suspense } from "react";
import type { Metadata } from "next";
import { Icon } from "@/components/Icons";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { collections } from "@/lib/collections";
import { isDbConfigured } from "@/lib/env";
import type { PlanDoc } from "@/lib/types";

export const metadata: Metadata = {
  title: "Create your business",
  description:
    "Create a Saathi Business account and start your 7-day free trial with Google, Apple or email.",
};

export default function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <main className="flex min-h-screen bg-sand-50">
      <aside className="relative hidden w-[40%] flex-col justify-between overflow-hidden bg-ink-950 p-10 text-white lg:flex xl:p-14">
        <div aria-hidden="true" className="grid-lines absolute inset-0 opacity-60" />
        <div aria-hidden="true" className="absolute -right-24 top-0 h-96 w-96 rounded-full bg-brand-600/25 blur-3xl" />
        <div className="relative flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-brand-300">
          <span className="h-1.5 w-1.5 rounded-full bg-gold-400" />
          Saathi Business
        </div>
        <div className="relative">
          <p className="text-[2.3rem] font-extrabold leading-[1.05] tracking-[-0.04em]">
            Your business,
            <br />
            <span className="text-brand-300">online.</span>
          </p>
          <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-white/50">
            Request a workspace, get a plan assigned, then sign in from anywhere to run
            billing, stock, khata and books.
          </p>
          <ol className="mt-8 space-y-4">
            {[
              { step: "1", title: "Create your account", body: "Your name, email and password — or continue with Google or Apple." },
              { step: "2", title: "Tell us about the business", body: "Business name, contact details and the plan you want." },
              { step: "3", title: "Start your 7-day trial", body: "Your workspace opens instantly on a 7-day trial. No approval wait, no card required." },
            ].map((item) => (
              <li key={item.step} className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-400/20 text-[11px] font-extrabold text-brand-200">
                  {item.step}
                </span>
                <span>
                  <span className="block text-[12px] font-bold text-white">{item.title}</span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-white/45">{item.body}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <p className="relative flex items-center gap-1.5 text-[10px] font-semibold text-white/30">
          <Icon name="shield" size={11} /> One business can never see another business&apos;s data.
        </p>
      </aside>

      <div className="flex flex-1 items-center justify-center px-5 py-12 sm:px-10">
        <Suspense fallback={<RegisterFallback />}>
          <RegisterContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function RegisterContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const configured = isDbConfigured();
  let plans: PlanDoc[] = [];
  if (configured) {
    try {
      const { plans: planCollection } = await collections();
      plans = await planCollection.find({ status: "active" }).sort({ priceNpr: 1 }).toArray();
    } catch {
      plans = [];
    }
  }

  return (
    <div className="flex w-full flex-col items-center">
      {!configured && (
        <div className="mb-5 w-full max-w-[520px] rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11.5px] font-semibold leading-relaxed text-amber-800">
          Registration opens once the database is configured. Set{" "}
          <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[10.5px]">MONGODB_URI</code>{" "}
          in <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[10.5px]">.env.local</code>{" "}
          (see .env.example).
        </div>
      )}
      <RegisterForm plans={plans} error={params.error} />
    </div>
  );
}

function RegisterFallback() {
  return (
    <div className="h-[480px] w-full max-w-[520px] animate-pulse rounded-2xl bg-sand-100" aria-hidden="true" />
  );
}
