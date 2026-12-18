import { Suspense } from "react";
import type { Metadata } from "next";
import { Icon } from "@/components/Icons";
import { LoginForm } from "@/components/auth/LoginForm";
import { isDbConfigured } from "@/lib/env";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to Saathi Business.",
};

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  return (
    <main className="flex min-h-screen bg-sand-50">
      <aside className="relative hidden w-[44%] flex-col justify-between overflow-hidden bg-ink-950 p-10 text-white lg:flex xl:p-14">
        <div aria-hidden="true" className="grid-lines absolute inset-0 opacity-60" />
        <div aria-hidden="true" className="absolute -left-24 bottom-0 h-96 w-96 rounded-full bg-brand-600/25 blur-3xl" />
        <div className="relative flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-brand-300">
          <span className="h-1.5 w-1.5 rounded-full bg-gold-400" />
          Saathi Business
        </div>
        <div className="relative">
          <p className="text-[2.3rem] font-extrabold leading-[1.05] tracking-[-0.04em]">
            Enter once.
            <br />
            Run everything.
          </p>
          <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-white/50">
            One connected system for billing, stock, khata, payments and tax-ready books.
          </p>
          <ul className="mt-8 space-y-3">
            {[
              "Every business isolated by its own membership",
              "Master admin controls plans and subscriptions",
              "Business admins manage their own team",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-[12px] font-semibold text-white/70">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-400/20 text-brand-300">
                  <Icon name="check" size={11} />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-[10px] font-semibold text-white/30">
          © 2026 A One Skills Tech Solution Pvt. Ltd.
        </p>
      </aside>

      <div className="flex flex-1 items-center justify-center px-5 py-12 sm:px-10">
        <Suspense fallback={<LoginFallback />}>
          <LoginContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const next =
    params.next && params.next.startsWith("/") && !params.next.startsWith("//")
      ? params.next
      : undefined;

  return (
    <div className="flex w-full flex-col items-center">
      {!isDbConfigured() && (
        <div className="mb-5 w-full max-w-[400px] rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11.5px] font-semibold leading-relaxed text-amber-800">
          MongoDB is not configured yet. Copy{" "}
          <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[10.5px]">.env.example</code>{" "}
          to <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[10.5px]">.env.local</code>{" "}
          and set <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[10.5px]">MONGODB_URI</code>{" "}
          plus your master admin credentials.
        </div>
      )}
      <LoginForm next={next} error={params.error} />
    </div>
  );
}

function LoginFallback() {
  return (
    <div className="h-72 w-full max-w-[400px] animate-pulse rounded-2xl bg-sand-100" aria-hidden="true" />
  );
}
