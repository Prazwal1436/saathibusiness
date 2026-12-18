"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  errorMessage,
  field,
  isNextControlFlow,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { toPaisa } from "@/lib/money";
import {
  canOverride,
  canPostDocuments,
  requireBusinessAccess,
} from "@/server/auth";
import { parseLineForm } from "@/server/documents";
import {
  cancelOrder,
  createOrder,
  fulfillOrder,
  setOrderStatus,
} from "@/server/orders";
import {
  releaseOrderStock,
  reserveOrderStock,
} from "@/server/order-reservations";
import type { OrderStatus, PaymentMethod } from "@/lib/types";

const METHODS: PaymentMethod[] = ["cash", "bank", "qr", "credit"];

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}`);
  revalidatePath(`/business/${businessId}/orders`);
}

export async function createOrderAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to create orders." };
    }

    const rawLines = parseLineForm(formData);
    if (rawLines.length === 0) return { error: "Add at least one item to the order." };

    const methodRaw = optionalField(formData, "advanceMethod");
    const advanceMethod = (METHODS as string[]).includes(methodRaw)
      ? (methodRaw as PaymentMethod)
      : "cash";
    const dueRaw = optionalField(formData, "dueDate");

    const order = await createOrder({
      businessId,
      userId: user._id,
      userRole: user.role,
      customerId: optionalField(formData, "customerId") || null,
      rawLines,
      advance: toPaisa(optionalField(formData, "advance")),
      advanceMethod,
      dueDate: dueRaw ? new Date(`${dueRaw}T00:00:00`) : null,
      notes: optionalField(formData, "notes").slice(0, 240),
    });

    refresh(businessId);
    return { ok: true, message: `Order ${order.orderNumber} created.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function setOrderStatusAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const orderId = String(formData.get("orderId") ?? "");
  const status = String(formData.get("status") ?? "") as OrderStatus;
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!canPostDocuments(membership)) return;

  await setOrderStatus({
    businessId,
    orderId,
    status,
    userId: user._id,
    userRole: user.role,
  });
  refresh(businessId);
}

export async function fulfillOrderAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const orderId = String(formData.get("orderId") ?? "");
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!canPostDocuments(membership)) return;

  const saleId = await fulfillOrder({
    businessId,
    orderId,
    userId: user._id,
    userRole: user.role,
  });
  refresh(businessId);
  revalidatePath(`/business/${businessId}/sales`);
  redirect(`/business/${businessId}/sales/${saleId}`);
}

export async function cancelOrderAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const orderId = String(formData.get("orderId") ?? "");
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!canOverride(membership)) return;

  await cancelOrder({
    businessId,
    orderId,
    userId: user._id,
    userRole: user.role,
  });
  refresh(businessId);
}

export async function reserveOrderStockAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const orderId = field(formData, "orderId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to reserve stock." };
    }

    const reserved = await reserveOrderStock({
      businessId,
      orderId,
      userId: user._id,
      userRole: user.role,
    });
    refresh(businessId);
    return {
      ok: true,
      message:
        reserved > 0
          ? `${reserved} unit${reserved === 1 ? "" : "s"} reserved for this order.`
          : "Nothing to reserve (services only).",
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function releaseOrderStockAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const orderId = field(formData, "orderId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to release stock." };
    }

    const released = await releaseOrderStock({
      businessId,
      orderId,
      userId: user._id,
      userRole: user.role,
    });
    refresh(businessId);
    return {
      ok: true,
      message:
        released > 0
          ? `${released} unit${released === 1 ? "" : "s"} released back to available stock.`
          : "Nothing was reserved.",
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
