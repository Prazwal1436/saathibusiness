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
import { canManageInventory, requireBusinessAccess } from "@/server/auth";
import {
  cancelWorkOrder,
  completeWorkOrder,
  createBom,
  createWorkOrder,
  recordWorkOrderQuality,
  startWorkOrder,
} from "@/server/production";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}/production`);
  revalidatePath(`/business/${businessId}/inventory`);
  revalidatePath(`/business/${businessId}`);
}

export async function createBomAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to define production." };
    }

    const componentIds = formData.getAll("componentProductId").map(String);
    const componentQtys = formData.getAll("componentQty").map(String);

    const doc = await createBom({
      businessId,
      userId: user._id,
      userRole: user.role,
      productId: field(formData, "productId"),
      outputQty: numberField(formData, "outputQty", "Output quantity", {
        min: 0.001,
        fallback: 1,
      }),
      components: componentIds.map((productId, index) => ({
        productId,
        qty: Number(componentQtys[index] ?? 0),
      })),
      labourCost: toPaisa(optionalField(formData, "labourCost")),
      overheadCost: toPaisa(optionalField(formData, "overheadCost")),
      notes: optionalField(formData, "notes").slice(0, 300),
    });

    refresh(businessId);
    return { ok: true, message: `Bill of materials saved for ${doc.productName}.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function createWorkOrderAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to create work orders." };
    }

    const doc = await createWorkOrder({
      businessId,
      bomId: field(formData, "bomId"),
      qtyPlanned: numberField(formData, "qtyPlanned", "Planned quantity", {
        min: 0.001,
        fallback: 1,
      }),
      assignedTo: optionalField(formData, "assignedTo").slice(0, 80),
      orderId: optionalField(formData, "orderId") || null,
      notes: optionalField(formData, "notes").slice(0, 300),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: `Work order ${doc.workOrderNumber} created.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function startWorkOrderAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const workOrderId = field(formData, "workOrderId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to start production." };
    }

    const doc = await startWorkOrder({ businessId, workOrderId, userId: user._id, userRole: user.role });
    refresh(businessId);
    return {
      ok: true,
      message: `${doc.workOrderNumber} started. Materials consumed: ${doc.materials.length}.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function recordQualityAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const workOrderId = field(formData, "workOrderId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to inspect production." };
    }

    const passed = optionalField(formData, "result") !== "failed";
    await recordWorkOrderQuality({
      businessId,
      workOrderId,
      passed,
      note: optionalField(formData, "note").slice(0, 300),
      userId: user._id,
      userRole: user.role,
    });
    refresh(businessId);
    return { ok: true, message: passed ? "Quality passed." : "Quality failure recorded." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function completeWorkOrderAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const workOrderId = field(formData, "workOrderId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to complete production." };
    }

    const labourRaw = optionalField(formData, "labourCost");
    const overheadRaw = optionalField(formData, "overheadCost");
    const doc = await completeWorkOrder({
      businessId,
      workOrderId,
      qtyProduced: numberField(formData, "qtyProduced", "Produced quantity", {
        min: 0.001,
      }),
      wastageQty: numberField(formData, "wastageQty", "Wastage", {
        min: 0,
        fallback: 0,
      }),
      labourCost: labourRaw ? toPaisa(labourRaw) : undefined,
      overheadCost: overheadRaw ? toPaisa(overheadRaw) : undefined,
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return {
      ok: true,
      message: `${doc.workOrderNumber} completed: ${doc.qtyProduced} units at ${(doc.unitCost / 100).toFixed(2)} each.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function cancelWorkOrderAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const workOrderId = field(formData, "workOrderId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to cancel production." };
    }

    await cancelWorkOrder({ businessId, workOrderId, userId: user._id, userRole: user.role });
    refresh(businessId);
    return { ok: true, message: "Work order cancelled." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
