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
import type { RepairStatus } from "@/lib/types";
import {
  canManageInventory,
  canPostDocuments,
  requireBusinessAccess,
} from "@/server/auth";
import {
  addRepairPart,
  approveRepair,
  createRepairJob,
  deliverRepair,
  invoiceRepair,
  moveRepairStatus,
} from "@/server/repairs";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}/repairs`);
  revalidatePath(`/business/${businessId}`);
}

function parseDate(raw: string): Date | null {
  if (!raw) return null;
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
  return date;
}

export async function createRepairJobAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to create repair jobs." };
    }

    const doc = await createRepairJob({
      businessId,
      userId: user._id,
      userRole: user.role,
      customerId: optionalField(formData, "customerId") || null,
      customerName: optionalField(formData, "customerName").slice(0, 90) || "Walk-in customer",
      customerPhone: optionalField(formData, "customerPhone").slice(0, 30),
      itemName: field(formData, "itemName", { min: 2, max: 120 }),
      serialNumber: optionalField(formData, "serialNumber").slice(0, 80),
      reportedProblem: optionalField(formData, "reportedProblem").slice(0, 500),
      conditionNotes: optionalField(formData, "conditionNotes").slice(0, 500),
      photoReferences: optionalField(formData, "photoReferences").slice(0, 500),
      estimatedCharges: toPaisa(optionalField(formData, "estimatedCharges")),
      assignedTechnician: optionalField(formData, "assignedTechnician").slice(0, 80),
      expectedCompletionAt: parseDate(optionalField(formData, "expectedCompletionAt")),
      labourCharge: toPaisa(optionalField(formData, "labourCharge")),
      taxRate: numberField(formData, "taxRate", "Tax rate", {
        min: 0,
        max: 100,
        fallback: 13,
      }),
      notes: optionalField(formData, "notes").slice(0, 500),
    });

    refresh(businessId);
    return { ok: true, message: `Job card ${doc.jobNumber} created.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function addRepairPartAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const jobId = field(formData, "jobId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to consume parts." };
    }

    await addRepairPart({
      businessId,
      jobId,
      productId: field(formData, "productId"),
      qty: numberField(formData, "qty", "Quantity", { min: 0.001 }),
      chargedAmount: toPaisa(optionalField(formData, "chargedAmount")),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: "Part added, stock reduced and cost posted." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function repairStatusAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const jobId = field(formData, "jobId");
    const status = field(formData, "status") as RepairStatus;
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to update repairs." };
    }

    await moveRepairStatus({
      businessId,
      jobId,
      status,
      note: optionalField(formData, "note").slice(0, 300),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: `Job moved to ${status.replace(/_/g, " ")}.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function approveRepairAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const jobId = field(formData, "jobId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to update repairs." };
    }

    await approveRepair({
      businessId,
      jobId,
      approvedBy: optionalField(formData, "approvedBy").slice(0, 90) || "Customer",
      note: optionalField(formData, "note").slice(0, 300),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: "Customer approval recorded." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function invoiceRepairAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const jobId = field(formData, "jobId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to invoice repairs." };
    }

    const saleId = await invoiceRepair({
      businessId,
      jobId,
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    revalidatePath(`/business/${businessId}/sales`);
    return {
      ok: true,
      message: `Repair invoiced. Open the invoice from Sales (${saleId.slice(-6)}).`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function deliverRepairAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const jobId = field(formData, "jobId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to deliver repairs." };
    }

    await deliverRepair({
      businessId,
      jobId,
      warrantyUntil: parseDate(optionalField(formData, "warrantyUntil")),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: "Item delivered. Warranty saved." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
