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
import {
  canManageFinance,
  canPostDocuments,
  requireBusinessAccess,
} from "@/server/auth";
import {
  cancelRental,
  checkoutRental,
  createRental,
  extendRental,
  invoiceRental,
  returnRental,
} from "@/server/rentals";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}/rentals`);
  revalidatePath(`/business/${businessId}`);
}

function parseDate(raw: string, label: string): Date {
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (!raw || Number.isNaN(date.getTime())) throw new Error(`Enter a valid ${label}.`);
  return date;
}

export async function createRentalAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to create rentals." };
    }

    const doc = await createRental({
      businessId,
      userId: user._id,
      userRole: user.role,
      customerId: optionalField(formData, "customerId") || null,
      customerName: optionalField(formData, "customerName").slice(0, 90),
      customerPhone: optionalField(formData, "customerPhone").slice(0, 30),
      productId: optionalField(formData, "productId") || null,
      itemName: field(formData, "itemName", { min: 2, max: 120 }),
      qty: numberField(formData, "qty", "Quantity", { min: 0.001, fallback: 1 }),
      startDate: parseDate(optionalField(formData, "startDate"), "pickup date"),
      endDate: parseDate(optionalField(formData, "endDate"), "return date"),
      rateAmount: toPaisa(optionalField(formData, "rateAmount")),
      deposit: toPaisa(optionalField(formData, "deposit")),
      conditionOut: optionalField(formData, "conditionOut").slice(0, 300),
      notes: optionalField(formData, "notes").slice(0, 300),
    });

    refresh(businessId);
    return { ok: true, message: `Rental ${doc.rentalNumber} reserved.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function checkoutRentalAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const rentalId = field(formData, "rentalId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to hand over rentals." };
    }

    const methodRaw = optionalField(formData, "depositMethod");
    const depositMethod = (["cash", "bank", "qr", "wallet", "fonepay"] as const).includes(
      methodRaw as "cash",
    )
      ? (methodRaw as "cash" | "bank" | "qr" | "wallet" | "fonepay")
      : "cash";

    await checkoutRental({ businessId, rentalId, depositMethod, userId: user._id, userRole: user.role });
    refresh(businessId);
    return { ok: true, message: "Item handed over; deposit recorded as a liability." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function extendRentalAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const rentalId = field(formData, "rentalId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to extend rentals." };
    }

    await extendRental({
      businessId,
      rentalId,
      days: numberField(formData, "days", "Extra days", { min: 1 }),
      extraCharge: toPaisa(optionalField(formData, "extraCharge")),
      userId: user._id,
      userRole: user.role,
    });
    refresh(businessId);
    return { ok: true, message: "Rental extended." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function returnRentalAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const rentalId = field(formData, "rentalId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to settle rentals." };
    }

    await returnRental({
      businessId,
      rentalId,
      conditionIn: optionalField(formData, "conditionIn").slice(0, 300),
      lateFee: toPaisa(optionalField(formData, "lateFee")),
      damageCharge: toPaisa(optionalField(formData, "damageCharge")),
      userId: user._id,
      userRole: user.role,
    });
    refresh(businessId);
    return { ok: true, message: "Item returned and deposit settled." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function invoiceRentalAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const rentalId = field(formData, "rentalId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to invoice rentals." };
    }

    const saleId = await invoiceRental({ businessId, rentalId, userId: user._id, userRole: user.role });
    refresh(businessId);
    revalidatePath(`/business/${businessId}/sales`);
    return { ok: true, message: `Rental invoiced (${saleId.slice(-6)}). See Sales.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function cancelRentalAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const rentalId = field(formData, "rentalId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to cancel rentals." };
    }

    await cancelRental({ businessId, rentalId, userId: user._id, userRole: user.role });
    refresh(businessId);
    return { ok: true, message: "Reservation cancelled." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
