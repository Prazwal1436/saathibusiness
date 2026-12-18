import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { JOB_CATEGORIES } from "@/server/jobs";

export default function JobsPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-sand-50">
          <p className="text-[12px] font-semibold text-ink-400">Loading opportunities…</p>
        </main>
      }
    >
      <Jobs />
    </Suspense>
  );
}

async function Jobs() {
  await connection();
  const { jobPosts } = await collections();
  const now = new Date();
  const posts = await jobPosts
    .find({
      status: "open",
      $or: [{ closesAt: null }, { closesAt: { $gt: now } }],
    })
    .sort({ publishedAt: -1 })
    .limit(100)
    .toArray();

  const labelFor = (key: string) =>
    JOB_CATEGORIES.find((entry) => entry.key === key)?.label ?? key;

  return (
    <main className="min-h-screen bg-sand-50">
      <header className="bg-ink-950 px-5 py-10 text-white">
        <div className="mx-auto max-w-4xl">
          <p className="text-[9px] font-extrabold uppercase tracking-[0.22em] text-brand-300">
            Saathi Business
          </p>
          <h1 className="mt-2 text-[30px] font-extrabold tracking-[-0.03em]">
            Jobs &amp; work opportunities
          </h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-white/70">
            Vacancies published by businesses on Saathi. Apply directly; your
            details go only to that business.
          </p>
        </div>
      </header>

      <div className="mx-auto max-w-4xl space-y-3 px-5 py-10">
        {posts.length === 0 ? (
          <p className="rounded-2xl border border-line bg-white px-4 py-6 text-center text-[12px] font-semibold text-ink-400">
            No open vacancies right now. Check back later.
          </p>
        ) : (
          posts.map((post) => (
            <Link
              key={post._id}
              href={`/jobs/${post._id}`}
              className="block rounded-2xl border border-line bg-white p-4 shadow-card transition-colors hover:border-brand-200"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[13px] font-extrabold text-ink-950">{post.title}</p>
                  <p className="mt-0.5 text-[10.5px] font-semibold text-ink-400">
                    {post.businessName}
                    {post.location ? ` · ${post.location}` : ""} ·{" "}
                    {labelFor(post.category)}
                  </p>
                </div>
                <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[9px] font-extrabold text-brand-700 ring-1 ring-inset ring-brand-200">
                  {post.employmentType.replace(/_/g, " ")}
                </span>
              </div>
              <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-ink-500">
                {post.description || "Open the listing for details."}
              </p>
              <p className="mt-2 text-[9px] font-bold uppercase tracking-[0.08em] text-ink-400">
                {post.openings} opening{post.openings === 1 ? "" : "s"} ·{" "}
                {post.showSalary && (post.salaryMin || post.salaryMax)
                  ? `${formatPaisa(post.salaryMin)} – ${formatPaisa(post.salaryMax)}`
                  : "Salary discussed with the employer"}{" "}
                · posted {formatDate(post.publishedAt)}
              </p>
            </Link>
          ))
        )}
      </div>
    </main>
  );
}
