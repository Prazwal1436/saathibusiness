"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  field,
  isNextControlFlow,
  numberField,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { toPaisa } from "@/lib/money";
import type { JobCategory } from "@/lib/types";
import {
  canManageFinance,
  canManageTeam,
  hasBusinessPermission,
  requireBusinessAccess,
} from "@/server/auth";
import {
  applyToJob,
  createJobPost,
  decideApplicant,
  hireApplicant,
  JOB_CATEGORIES,
  setJobPostStatus,
} from "@/server/jobs";
import { limitMessage, requestKey } from "@/server/rate-limit";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}/jobs`);
  revalidatePath("/jobs");
}

function parseDate(raw: string): Date | null {
  if (!raw) return null;
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
  return date;
}

const CATEGORY_KEYS = JOB_CATEGORIES.map((entry) => entry.key);

export async function createJobPostAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageTeam(membership) && !canManageFinance(membership)) {
      return { error: "You do not have permission to publish vacancies." };
    }

    const categoryRaw = optionalField(formData, "category");
    const category: JobCategory = CATEGORY_KEYS.includes(categoryRaw as JobCategory)
      ? (categoryRaw as JobCategory)
      : "other";
    const typeRaw = optionalField(formData, "employmentType");
    const employmentType = (
      ["full_time", "part_time", "contract", "daily", "temporary"] as const
    ).includes(typeRaw as "full_time")
      ? (typeRaw as "full_time" | "part_time" | "contract" | "daily" | "temporary")
      : "full_time";

    const doc = await createJobPost({
      businessId,
      userId: user._id,
      userRole: user.role,
      title: field(formData, "title", { min: 2, max: 120 }),
      category,
      description: optionalField(formData, "description").slice(0, 1000),
      employmentType,
      location: optionalField(formData, "location").slice(0, 120),
      openings: Math.round(numberField(formData, "openings", "Openings", { min: 1, max: 100, fallback: 1 })),
      salaryMin: toPaisa(optionalField(formData, "salaryMin")),
      salaryMax: toPaisa(optionalField(formData, "salaryMax")),
      showSalary: formData.get("showSalary") === "on",
      contactPhone: optionalField(formData, "contactPhone").slice(0, 30),
      contactEmail: optionalField(formData, "contactEmail").slice(0, 120),
      closesAt: parseDate(optionalField(formData, "closesAt")),
    });

    refresh(businessId);
    return { ok: true, message: `Vacancy ${doc.vacancyNumber} published.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function toggleJobPostAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const jobPostId = String(formData.get("jobPostId") ?? "");
  const open = formData.get("open") === "on";
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!canManageTeam(membership) && !canManageFinance(membership)) return;

  await setJobPostStatus({
    businessId,
    jobPostId,
    open,
    userId: user._id,
    userRole: user.role,
  });
  refresh(businessId);
}

export async function decideApplicantAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const applicantId = field(formData, "applicantId");
    const status = optionalField(formData, "status") === "rejected" ? "rejected" : "shortlisted";
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageTeam(membership) && !canManageFinance(membership)) {
      return { error: "You do not have permission to screen applicants." };
    }

    await decideApplicant({
      businessId,
      applicantId,
      status,
      userId: user._id,
      userRole: user.role,
    });
    refresh(businessId);
    return { ok: true, message: `Applicant ${status}.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function hireApplicantAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const applicantId = field(formData, "applicantId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!hasBusinessPermission(membership, "payroll") && !canManageFinance(membership)) {
      return { error: "You do not have permission to create employee profiles." };
    }

    const employeeId = await hireApplicant({
      businessId,
      applicantId,
      designation: optionalField(formData, "designation").slice(0, 80),
      baseSalary: toPaisa(optionalField(formData, "baseSalary")),
      userId: user._id,
      userRole: user.role,
    });
    refresh(businessId);
    revalidatePath(`/business/${businessId}/staff`);
    return { ok: true, message: `Employee profile created (${employeeId.slice(-6)}).` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

/** Public application form. Honeypot + rate limit; no account required. */
export async function applyToJobAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    if (optionalField(formData, "company")) {
      return { error: "Could not send this application." };
    }
    const jobPostId = field(formData, "jobPostId");
    const limited = await limitMessage([
      {
        key: await requestKey(`job-apply:${jobPostId}`),
        limit: 10,
        windowSeconds: 3600,
      },
    ]);
    if (limited) return { error: limited };

    await applyToJob({
      jobPostId,
      name: field(formData, "name", { min: 2, max: 90 }),
      phone: field(formData, "phone", { min: 6, max: 30 }),
      email: optionalField(formData, "email").slice(0, 120),
      message: optionalField(formData, "message").slice(0, 1000),
      experience: optionalField(formData, "experience").slice(0, 500),
    });

    return { ok: true, message: "Application sent. The business will contact you." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
