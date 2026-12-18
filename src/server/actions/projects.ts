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
import type { ProjectStatus } from "@/lib/types";
import {
  canManageFinance,
  canPostDocuments,
  requireBusinessAccess,
} from "@/server/auth";
import {
  addProjectMilestone,
  approveMilestone,
  createProject,
  invoiceMilestone,
  recordProjectExpense,
  updateProjectProgress,
} from "@/server/projects";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}/projects`);
  revalidatePath(`/business/${businessId}`);
}

function parseDate(raw: string): Date | null {
  if (!raw) return null;
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
  return date;
}

export async function createProjectAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to create projects." };
    }

    const milestoneNames = formData.getAll("milestoneName").map(String);
    const milestoneAmounts = formData.getAll("milestoneAmount").map(String);
    const milestoneDates = formData.getAll("milestoneDueDate").map(String);

    const doc = await createProject({
      businessId,
      userId: user._id,
      userRole: user.role,
      name: field(formData, "name", { min: 2, max: 120 }),
      customerId: optionalField(formData, "customerId") || null,
      contractValue: toPaisa(optionalField(formData, "contractValue")),
      budget: toPaisa(optionalField(formData, "budget")),
      startDate: parseDate(optionalField(formData, "startDate")),
      endDate: parseDate(optionalField(formData, "endDate")),
      deliverables: optionalField(formData, "deliverables").slice(0, 500),
      assignedStaff: optionalField(formData, "assignedStaff").slice(0, 200),
      notes: optionalField(formData, "notes").slice(0, 500),
      milestones: milestoneNames.map((name, index) => ({
        name,
        amount: toPaisa(milestoneAmounts[index] ?? ""),
        dueDate: parseDate(milestoneDates[index] ?? ""),
      })),
    });

    refresh(businessId);
    return { ok: true, message: `Project ${doc.projectNumber} created.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function addMilestoneAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to change projects." };
    }

    await addProjectMilestone({
      businessId,
      projectId: field(formData, "projectId"),
      name: field(formData, "name", { min: 2, max: 120 }),
      amount: toPaisa(optionalField(formData, "amount")),
      dueDate: parseDate(optionalField(formData, "dueDate")),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: "Milestone added." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function approveMilestoneAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to approve milestones." };
    }

    await approveMilestone({
      businessId,
      projectId: field(formData, "projectId"),
      milestoneId: field(formData, "milestoneId"),
      approvedBy: optionalField(formData, "approvedBy").slice(0, 90) || user.name,
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: "Milestone approved." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function invoiceMilestoneAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to invoice milestones." };
    }

    const saleId = await invoiceMilestone({
      businessId,
      projectId: field(formData, "projectId"),
      milestoneId: field(formData, "milestoneId"),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    revalidatePath(`/business/${businessId}/sales`);
    return { ok: true, message: `Milestone invoiced (${saleId.slice(-6)}). See Sales.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function recordProjectExpenseAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to record project expenses." };
    }

    const methodRaw = optionalField(formData, "method");
    const method = (["cash", "bank", "qr", "wallet", "fonepay"] as const).includes(
      methodRaw as "cash",
    )
      ? (methodRaw as "cash" | "bank" | "qr" | "wallet" | "fonepay")
      : "cash";

    await recordProjectExpense({
      businessId,
      projectId: field(formData, "projectId"),
      description: field(formData, "description", { min: 2, max: 160 }),
      amount: toPaisa(optionalField(formData, "amount")),
      method,
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: "Expense recorded and posted." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function updateProjectProgressAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to update projects." };
    }

    const statusRaw = optionalField(formData, "status");
    const allowed: ProjectStatus[] = [
      "planning",
      "active",
      "on_hold",
      "completed",
      "cancelled",
    ];
    const status = allowed.includes(statusRaw as ProjectStatus)
      ? (statusRaw as ProjectStatus)
      : "active";

    await updateProjectProgress({
      businessId,
      projectId: field(formData, "projectId"),
      status,
      progress: numberField(formData, "progress", "Progress", {
        min: 0,
        max: 100,
        fallback: 0,
      }),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: "Project progress saved." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
