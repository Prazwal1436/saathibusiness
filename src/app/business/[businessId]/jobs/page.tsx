import { Suspense } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard, type BadgeTone } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import {
  canManageFinance,
  canManageTeam,
  requireBusinessAccess,
} from "@/server/auth";
import {
  createJobPostAction,
  decideApplicantAction,
  hireApplicantAction,
  toggleJobPostAction,
} from "@/server/actions/jobs";
import { JOB_CATEGORIES } from "@/server/jobs";

export default function BusinessJobsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BusinessJobs params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const applicantTone: Record<string, BadgeTone> = {
  new: "amber",
  shortlisted: "sky",
  hired: "brand",
  rejected: "red",
};

async function BusinessJobs({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);
  const canManage = canManageTeam(membership) || canManageFinance(membership);

  const { jobApplicants, jobPosts } = await collections();
  const posts = await jobPosts
    .find({ businessId })
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();
  const applicants = posts.length
    ? await jobApplicants
        .find({ jobPostId: { $in: posts.map((post) => post._id) } })
        .sort({ appliedAt: -1 })
        .limit(300)
        .toArray()
    : [];

  const openPosts = posts.filter((post) => post.status === "open");
  const newApplicants = applicants.filter((entry) => entry.status === "new");
  const hired = applicants.filter((entry) => entry.status === "hired");

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Employment
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Jobs &amp; applicants
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Publish vacancies to the public jobs board. Applicant details stay
          separate from payroll; hiring creates an employee profile only after
          approval.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Open vacancies" value={openPosts.length} hint={`${posts.length} total`} icon="users" />
        <StatCard label="New applicants" value={newApplicants.length} hint="Not screened" icon="mail" tone="gold" />
        <StatCard label="Shortlisted" value={applicants.filter((entry) => entry.status === "shortlisted").length} hint="Ready to interview" icon="check" tone="sky" />
        <StatCard label="Hired" value={hired.length} hint="Converted to staff" icon="user-check" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <SectionCard title="Your vacancies" description="Public listings show only the fields you publish.">
          {posts.length === 0 ? (
            <EmptyState icon="users" title="No vacancies" body="Publish a job with the form beside this card." />
          ) : (
            <ul className="divide-y divide-line/70">
              {posts.map((post) => {
                const postApplicants = applicants.filter(
                  (entry) => entry.jobPostId === post._id,
                );
                return (
                  <li key={post._id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-ink-900">
                          {post.title}
                          <span className="font-mono text-[9px] font-bold text-ink-400">{post.vacancyNumber}</span>
                          <Badge tone={post.status === "open" ? "brand" : "neutral"}>{post.status}</Badge>
                        </p>
                        <p className="text-[9px] font-semibold text-ink-400">
                          {post.category} · {post.openings} opening{post.openings === 1 ? "" : "s"}
                          {post.showSalary && (post.salaryMin || post.salaryMax)
                            ? ` · ${formatPaisa(post.salaryMin)}–${formatPaisa(post.salaryMax)}`
                            : ""}
                          {post.closesAt ? ` · closes ${formatDate(post.closesAt)}` : ""}
                          {` · ${postApplicants.length} applicant${postApplicants.length === 1 ? "" : "s"}`}
                        </p>
                      </div>
                      <form action={toggleJobPostAction}>
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="jobPostId" value={post._id} />
                        {post.status !== "open" && <input type="hidden" name="open" value="on" />}
                        <button type="submit" className="rounded-lg border border-line bg-white px-2 py-1 text-[8.5px] font-bold text-ink-500 hover:text-ink-900">
                          {post.status === "open" ? "Close" : "Reopen"}
                        </button>
                      </form>
                    </div>

                    {postApplicants.length > 0 && (
                      <ul className="space-y-1.5 rounded-xl bg-sand-50 px-2.5 py-2">
                        {postApplicants.map((applicant) => (
                          <li key={applicant._id} className="flex flex-wrap items-center gap-2 py-1">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[10px] font-bold text-ink-800">
                                {applicant.name} · {applicant.phone}
                              </p>
                              <p className="truncate text-[8.5px] font-semibold text-ink-400">
                                {applicant.experience || "No experience noted"}
                                {applicant.email ? ` · ${applicant.email}` : ""}
                                {applicant.message ? ` · ${applicant.message}` : ""}
                              </p>
                            </div>
                            <Badge tone={applicantTone[applicant.status] ?? "neutral"}>{applicant.status}</Badge>

                            {(applicant.status === "new" || applicant.status === "shortlisted") && (
                              <ActionForm action={decideApplicantAction} submitLabel="Save" className="flex items-center gap-1" submitClassName="!px-2 !py-1 !text-[8px]">
                                <input type="hidden" name="businessId" value={businessId} />
                                <input type="hidden" name="applicantId" value={applicant._id} />
                                <select name="status" defaultValue="shortlisted" className="h-7 rounded-lg border border-line bg-white px-1.5 text-[8.5px] font-bold text-ink-600">
                                  <option value="shortlisted">Shortlist</option>
                                  <option value="rejected">Reject</option>
                                </select>
                              </ActionForm>
                            )}

                            {!applicant.employeeId && applicant.status !== "rejected" && (
                              <ActionForm action={hireApplicantAction} submitLabel="Hire" className="flex items-center gap-1" submitClassName="!px-2 !py-1 !text-[8px]">
                                <input type="hidden" name="businessId" value={businessId} />
                                <input type="hidden" name="applicantId" value={applicant._id} />
                                <input name="designation" maxLength={80} placeholder="Designation" className="h-7 w-24 rounded-lg border border-line bg-white px-1.5 text-[8.5px] font-semibold" />
                                <input name="baseSalary" type="number" min="0" step="0.01" placeholder="Salary" className="h-7 w-20 rounded-lg border border-line bg-white px-1.5 text-[8.5px] font-semibold" />
                              </ActionForm>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Publish a vacancy" description="Shown on the public jobs board while open.">
          {canManage ? (
            <ActionForm action={createJobPostAction} submitLabel="Publish vacancy" pendingLabel="Publishing…">
              <input type="hidden" name="businessId" value={businessId} />
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Title</span>
                <input name="title" required placeholder="Electrician for shop fittings" className={inputClass} />
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Category</span>
                  <select name="category" defaultValue="employee" className={inputClass}>
                    {JOB_CATEGORIES.map((entry) => (
                      <option key={entry.key} value={entry.key}>{entry.label}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Work type</span>
                  <select name="employmentType" defaultValue="full_time" className={inputClass}>
                    <option value="full_time">Full time</option>
                    <option value="part_time">Part time</option>
                    <option value="contract">Contract</option>
                    <option value="daily">Daily wage</option>
                    <option value="temporary">Temporary</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Openings</span>
                  <input name="openings" type="number" min="1" max="100" defaultValue="1" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Location</span>
                  <input name="location" placeholder="Birtamod, Jhapa" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Salary from</span>
                  <input name="salaryMin" type="number" min="0" step="0.01" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Salary to</span>
                  <input name="salaryMax" type="number" min="0" step="0.01" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Contact phone</span>
                  <input name="contactPhone" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Closes on</span>
                  <input name="closesAt" type="date" className={inputClass} />
                </label>
              </div>
              <label className="flex items-center gap-2 text-[9.5px] font-semibold text-ink-500">
                <input type="checkbox" name="showSalary" className="h-3.5 w-3.5 accent-brand-600" />
                Show the salary range publicly
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Description</span>
                <textarea name="description" rows={3} maxLength={1000} placeholder="Duties, timing, requirements…" className="w-full resize-none rounded-lg border border-line bg-sand-50 px-2.5 py-2 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Contact email</span>
                <input name="contactEmail" type="email" className={inputClass} />
              </label>
            </ActionForm>
          ) : (
            <p className="text-[10.5px] text-ink-400">
              Your role cannot publish vacancies. Ask the owner for Team or Financials access.
            </p>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
