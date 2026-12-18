import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ActionForm } from "@/components/admin/ActionForm";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { applyToJobAction } from "@/server/actions/jobs";
import { JOB_CATEGORIES } from "@/server/jobs";

export default function JobPage({
  params,
}: {
  params: Promise<{ jobPostId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-sand-50">
          <p className="text-[12px] font-semibold text-ink-400">Opening the vacancy…</p>
        </main>
      }
    >
      <Job params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-10 w-full rounded-xl border border-line bg-white px-3 text-[12px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:outline-none";

async function Job({ params }: { params: Promise<{ jobPostId: string }> }) {
  await connection();
  const { jobPostId } = await params;
  const { jobPosts } = await collections();
  const post = await jobPosts.findOne({ _id: jobPostId, status: "open" });
  if (!post) notFound();
  if (post.closesAt && post.closesAt < new Date()) notFound();

  const category =
    JOB_CATEGORIES.find((entry) => entry.key === post.category)?.label ?? post.category;

  return (
    <main className="min-h-screen bg-sand-50">
      <header className="bg-ink-950 px-5 py-8 text-white">
        <div className="mx-auto max-w-3xl">
          <Link href="/jobs" className="text-[9px] font-extrabold uppercase tracking-[0.22em] text-brand-300">
            ← All opportunities
          </Link>
          <h1 className="mt-3 text-[26px] font-extrabold tracking-[-0.03em]">{post.title}</h1>
          <p className="mt-1 text-[12px] font-semibold text-white/70">
            {post.businessName}
            {post.location ? ` · ${post.location}` : ""} · {category} ·{" "}
            {post.employmentType.replace(/_/g, " ")}
          </p>
        </div>
      </header>

      <div className="mx-auto max-w-3xl space-y-4 px-5 py-8">
        <article className="rounded-2xl border border-line bg-white p-5 shadow-card">
          <div className="flex flex-wrap gap-2 text-[9px] font-extrabold uppercase tracking-[0.08em] text-ink-400">
            <span>{post.vacancyNumber}</span>
            <span>· {post.openings} opening{post.openings === 1 ? "" : "s"}</span>
            <span>· posted {formatDate(post.publishedAt)}</span>
            {post.closesAt ? <span>· closes {formatDate(post.closesAt)}</span> : null}
          </div>
          <p className="mt-3 whitespace-pre-line text-[12px] leading-relaxed text-ink-600">
            {post.description || "The employer has not added a description yet."}
          </p>
          <p className="mt-4 text-[11px] font-bold text-ink-800">
            {post.showSalary && (post.salaryMin || post.salaryMax)
              ? `Salary: ${formatPaisa(post.salaryMin)} – ${formatPaisa(post.salaryMax)}`
              : "Salary: discussed with the employer"}
          </p>
          {(post.contactPhone || post.contactEmail) && (
            <p className="mt-1 text-[10.5px] font-semibold text-ink-400">
              Contact: {[post.contactPhone, post.contactEmail].filter(Boolean).join(" · ")}
            </p>
          )}
        </article>

        <section className="rounded-2xl border border-line bg-white p-5 shadow-card">
          <h2 className="text-[15px] font-extrabold text-ink-950">Apply for this job</h2>
          <p className="mt-1 text-[10.5px] leading-relaxed text-ink-400">
            Your details are shared only with this business. No Saathi account is needed.
          </p>
          <ActionForm
            action={applyToJobAction}
            submitLabel="Send application"
            pendingLabel="Sending…"
            className="mt-3 space-y-3"
          >
            <input type="hidden" name="jobPostId" value={post._id} />
            <input name="company" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
            <div className="grid gap-3 sm:grid-cols-2">
              <input name="name" required placeholder="Your name" className={inputClass} />
              <input name="phone" required placeholder="Phone" className={inputClass} />
              <input name="email" type="email" placeholder="Email (optional)" className={inputClass} />
              <input name="experience" placeholder="Experience / skills" className={inputClass} />
            </div>
            <textarea
              name="message"
              rows={4}
              maxLength={1000}
              placeholder="Why are you a good fit?"
              className="w-full resize-none rounded-xl border border-line bg-white px-3 py-2.5 text-[12px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:outline-none"
            />
          </ActionForm>
        </section>
      </div>
    </main>
  );
}
