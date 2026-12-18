import { Suspense } from "react";
import Link from "next/link";
import { PageSkeleton } from "@/components/admin/Loading";
import { SectionCard } from "@/components/admin/Ui";
import { requireBusinessAccess } from "@/server/auth";
import { ASSISTANT_SUGGESTIONS, askAssistant } from "@/server/assistant";

export default function AssistantPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Assistant params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const inputClass =
  "h-11 w-full rounded-xl border border-line bg-sand-50 px-3 text-[12.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Assistant({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { businessId } = await params;
  const { q } = await searchParams;
  await requireBusinessAccess(businessId);

  const answer = q ? await askAssistant({ businessId, question: q }) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Assistant
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Business assistant
        </h1>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">
          Ask in plain language. Answers come from your recorded data and stored
          tax rules only.
        </p>
      </div>

      <form action={`/business/${businessId}/assistant`} className="flex gap-2">
        <input
          name="q"
          defaultValue={q ?? ""}
          placeholder="e.g. Which products are selling slowly?"
          aria-label="Ask the assistant"
          className={inputClass}
        />
        <button
          type="submit"
          className="h-11 shrink-0 rounded-xl bg-ink-950 px-5 text-[12px] font-extrabold text-white hover:bg-ink-800"
        >
          Ask
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {ASSISTANT_SUGGESTIONS.map((suggestion) => (
          <Link
            key={suggestion}
            href={`/business/${businessId}/assistant?q=${encodeURIComponent(suggestion)}`}
            className="rounded-full border border-line bg-white px-3 py-1.5 text-[9.5px] font-bold text-ink-500 hover:border-brand-200 hover:text-brand-700"
          >
            {suggestion}
          </Link>
        ))}
      </div>

      {answer && (
        <SectionCard title={q ?? "Answer"} description={`Topic: ${answer.intent.replace(/_/g, " ")}`}>
          <p className="text-[12px] font-semibold leading-relaxed text-ink-800">
            {answer.summary}
          </p>

          {answer.bullets.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {answer.bullets.map((bullet, index) => (
                <li key={index} className="flex items-start gap-2 text-[10.5px] leading-relaxed text-ink-600">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand-500" />
                  {bullet}
                </li>
              ))}
            </ul>
          )}

          {answer.followUps.length > 0 && (
            <div className="mt-3 rounded-xl bg-sand-50 px-3 py-2.5">
              <p className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                What you could do next
              </p>
              <ul className="mt-1 space-y-1 text-[9.5px] leading-relaxed text-ink-500">
                {answer.followUps.map((followUp, index) => (
                  <li key={index}>{followUp}</li>
                ))}
              </ul>
            </div>
          )}

          {answer.sources.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {answer.sources.map((source) => (
                <Link
                  key={source.href}
                  href={source.href}
                  className="rounded-lg border border-line bg-white px-2.5 py-1 text-[9px] font-bold text-brand-700 hover:border-brand-200"
                >
                  {source.label} →
                </Link>
              ))}
            </div>
          )}
        </SectionCard>
      )}

      <div className="rounded-2xl border border-line bg-white px-4 py-3 text-[9.5px] leading-relaxed text-ink-400">
        The assistant only reads your records. It cannot change an invoice,
        payment or balance; that needs a person with permission. Legal and tax
        explanations come from verified rules your accountant stored, and should
        be confirmed before filing.
      </div>
    </div>
  );
}
