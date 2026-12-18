import "server-only";

import { collections, newId } from "@/lib/collections";
import type { JobApplicantDoc, JobCategory, JobPostDoc, UserRole } from "@/lib/types";
import { recordAudit } from "@/server/audit";
import { createEmployee } from "@/server/payroll";
import { nextSequence } from "@/server/sequences";

export const JOB_CATEGORIES: { key: JobCategory; label: string }[] = [
  { key: "employee", label: "Shop / office staff" },
  { key: "electrician", label: "Electrician" },
  { key: "plumber", label: "Plumber" },
  { key: "carpenter", label: "Carpenter" },
  { key: "cleaner", label: "Cleaner" },
  { key: "technician", label: "Technician" },
  { key: "driver", label: "Driver" },
  { key: "security", label: "Security" },
  { key: "other", label: "Other" },
];

export interface CreateJobPostInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  title: string;
  category: JobCategory;
  description: string;
  employmentType: JobPostDoc["employmentType"];
  location: string;
  openings: number;
  salaryMin: number;
  salaryMax: number;
  showSalary: boolean;
  contactPhone: string;
  contactEmail: string;
  closesAt: Date | null;
}

/** Public vacancy: only the fields below leave the business. */
export async function createJobPost(input: CreateJobPostInput): Promise<JobPostDoc> {
  const { businesses, jobPosts } = await collections();
  const business = await businesses.findOne({ _id: input.businessId });
  if (!business) throw new Error("Business not found.");

  const now = new Date();
  const year = now.getFullYear();
  const sequence = await nextSequence(input.businessId, `vacancy:${year}`);

  const doc: JobPostDoc = {
    _id: await newId(),
    businessId: input.businessId,
    businessName: business.name,
    vacancyNumber: `VAC-${year}-${String(sequence).padStart(4, "0")}`,
    title: input.title,
    category: input.category,
    description: input.description,
    employmentType: input.employmentType,
    location: input.location,
    openings: Math.max(1, input.openings),
    salaryMin: Math.max(0, input.salaryMin),
    salaryMax: Math.max(0, input.salaryMax),
    showSalary: input.showSalary,
    contactPhone: input.contactPhone,
    contactEmail: input.contactEmail,
    status: "open",
    publishedAt: now,
    closesAt: input.closesAt,
    createdAt: now,
    updatedAt: now,
    createdBy: input.userId,
  };
  await jobPosts.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "job.post",
    targetType: "job_post",
    targetId: doc._id,
    meta: { vacancyNumber: doc.vacancyNumber, title: doc.title },
  });

  return doc;
}

export async function setJobPostStatus(input: {
  businessId: string;
  jobPostId: string;
  open: boolean;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { jobPosts } = await collections();
  const result = await jobPosts.updateOne(
    { _id: input.jobPostId, businessId: input.businessId },
    { $set: { status: input.open ? "open" : "closed", updatedAt: new Date() } },
  );
  if (result.matchedCount === 0) throw new Error("Vacancy not found.");
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: input.open ? "job.reopen" : "job.close",
    targetType: "job_post",
    targetId: input.jobPostId,
  });
}

/** Public application. Only open vacancies accept one. */
export async function applyToJob(input: {
  jobPostId: string;
  name: string;
  phone: string;
  email: string;
  message: string;
  experience: string;
}): Promise<JobApplicantDoc> {
  const { jobApplicants, jobPosts } = await collections();
  const post = await jobPosts.findOne({ _id: input.jobPostId, status: "open" });
  if (!post) throw new Error("This vacancy is no longer open.");
  if (post.closesAt && post.closesAt < new Date()) {
    throw new Error("This vacancy has closed.");
  }

  const doc: JobApplicantDoc = {
    _id: await newId(),
    businessId: post.businessId,
    jobPostId: post._id,
    jobTitle: post.title,
    name: input.name,
    phone: input.phone,
    email: input.email,
    message: input.message,
    experience: input.experience,
    status: "new",
    appliedAt: new Date(),
    decidedAt: null,
    decidedBy: "",
    employeeId: null,
  };
  await jobApplicants.insertOne(doc);
  return doc;
}

export async function decideApplicant(input: {
  businessId: string;
  applicantId: string;
  status: "shortlisted" | "rejected";
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { jobApplicants } = await collections();
  const result = await jobApplicants.updateOne(
    { _id: input.applicantId, businessId: input.businessId, status: { $in: ["new", "shortlisted"] } },
    {
      $set: {
        status: input.status,
        decidedAt: new Date(),
        decidedBy: input.userId,
      },
    },
  );
  if (result.matchedCount === 0) throw new Error("Applicant not found or already decided.");
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: `job.applicant_${input.status}`,
    targetType: "job_applicant",
    targetId: input.applicantId,
  });
}

/**
 * Converts a hired applicant into an internal employee profile. The public
 * application stays public; payroll and employee data are created separately.
 */
export async function hireApplicant(input: {
  businessId: string;
  applicantId: string;
  designation: string;
  baseSalary: number;
  userId: string;
  userRole: UserRole;
}): Promise<string> {
  const { jobApplicants } = await collections();
  const applicant = await jobApplicants.findOne({
    _id: input.applicantId,
    businessId: input.businessId,
  });
  if (!applicant) throw new Error("Applicant not found.");
  if (applicant.employeeId) throw new Error("This applicant was already hired.");
  if (applicant.status === "rejected") throw new Error("This applicant was rejected.");

  const employee = await createEmployee({
    businessId: input.businessId,
    name: applicant.name,
    phone: applicant.phone,
    email: applicant.email,
    pan: "",
    ssfNumber: "",
    designation: input.designation,
    department: "",
    branchId: null,
    employmentType: "full_time",
    joinedAt: new Date(),
    baseSalary: input.baseSalary,
    allowances: 0,
    overtimeRate: 0,
    bankName: "",
    bankAccount: "",
    notes: `Hired from vacancy: ${applicant.jobTitle}`,
  });

  const now = new Date();
  await jobApplicants.updateOne(
    { _id: applicant._id, businessId: input.businessId },
    {
      $set: {
        status: "hired",
        employeeId: employee._id,
        decidedAt: now,
        decidedBy: input.userId,
      },
    },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "job.applicant_hired",
    targetType: "job_applicant",
    targetId: applicant._id,
    meta: { employeeId: employee._id, designation: input.designation },
  });

  return employee._id;
}
