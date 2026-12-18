"use server";

import { revalidatePath } from "next/cache";
import { collections, newId } from "@/lib/collections";
import {
  errorMessage,
  field,
  isNextControlFlow,
  numberField,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { addDays, addInterval } from "@/lib/dates";
import { toPaisa, percentOf } from "@/lib/money";
import { canManageFinance, canPostDocuments, requireBusinessAccess } from "@/server/auth";
import { recordAudit } from "@/server/audit";
import { createSale } from "@/server/sales";
import type { ServiceContractDoc, ServiceInterval, UserRole } from "@/lib/types";

const INTERVALS: ServiceInterval[] = [
  "daily",
  "weekly",
  "monthly",
  "quarterly",
  "four_monthly",
  "half_yearly",
  "yearly",
  "custom",
];

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}`);
  revalidatePath(`/business/${businessId}/services`);
  revalidatePath(`/business/${businessId}/sales`);
}

export async function createServiceContractAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canPostDocuments(membership)) {
      return { error: "You do not have permission to create service contracts." };
    }

    const customerId = field(formData, "customerId");
    const title = field(formData, "title", { min: 2, max: 90 });
    const amount = toPaisa(optionalField(formData, "amount"));
    if (amount <= 0) return { error: "Enter a service amount greater than zero." };
    const taxRate = numberField(formData, "taxRate", "Tax rate", {
      min: 0,
      max: 100,
      fallback: 0,
    });
    const intervalRaw = optionalField(formData, "interval");
    const interval = (INTERVALS as string[]).includes(intervalRaw)
      ? (intervalRaw as ServiceInterval)
      : "monthly";
    const startRaw = optionalField(formData, "startDate");
    const startDate = startRaw ? new Date(`${startRaw}T00:00:00`) : new Date();
    if (Number.isNaN(startDate.getTime())) return { error: "Enter a valid start date." };

    const { parties, serviceContracts } = await collections();
    const customer = await parties.findOne({ _id: customerId, businessId });
    if (!customer) return { error: "Customer not found in this business." };

    const now = new Date();
    const contractId = await newId();
    await serviceContracts.insertOne({
      _id: contractId,
      businessId,
      customerId,
      customerName: customer.name,
      title,
      amount,
      taxRate,
      interval,
      customIntervalDays:
        interval === "custom"
          ? Math.max(1, Math.round(numberField(formData, "customIntervalDays", "Custom interval days", { min: 1, max: 366, fallback: 30 })))
          : null,
      startDate,
      endDate: null,
      billingDay: Math.min(28, Math.max(1, Number(optionalField(formData, "billingDay")) || startDate.getDate())),
      dueDays: Math.max(0, Math.round(numberField(formData, "dueDays", "Due days", { min: 0, fallback: 7 }))),
      renewalNote: optionalField(formData, "renewalNote").slice(0, 240),
      status: "active",
      nextBillingAt: startDate,
      lastBilledAt: null,
      notes: optionalField(formData, "notes").slice(0, 240),
      createdAt: now,
      updatedAt: now,
    });

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "service_contract.create",
      targetType: "service_contract",
      targetId: contractId,
      meta: { title, amount, interval },
    });

    refresh(businessId);
    return { ok: true, message: `Service contract “${title}” created.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

function cycleEnd(
  start: Date,
  contract: Pick<ServiceContractDoc, "interval" | "customIntervalDays">,
): Date {
  if (contract.interval === "custom") {
    return addDays(start, Math.max(1, Math.round(contract.customIntervalDays ?? 30)));
  }
  return addInterval(start, contract.interval);
}

interface BillingActor {
  id: string;
  role: UserRole;
}

interface CycleResult {
  billed: boolean;
  /** True when a period already existed and the contract moved past it. */
  retry?: boolean;
  message: string;
}

/**
 * Bills exactly one due period. The unique (contract, period) index makes a
 * double run harmless: an existing period is skipped and the contract moves
 * past it instead of invoicing the customer twice.
 */
async function billNextCycle(
  businessId: string,
  contractId: string,
  actor: BillingActor,
): Promise<CycleResult> {
  const { billingOccurrences, serviceContracts } = await collections();
  const contract = await serviceContracts.findOne({ _id: contractId, businessId });
  if (!contract) return { billed: false, message: "Service contract not found." };
  if (contract.status !== "active") {
    return { billed: false, message: "This contract is not active." };
  }
  if (!contract.customerId) {
    return { billed: false, message: "Link a customer before billing." };
  }
  if (contract.nextBillingAt > new Date()) {
    return { billed: false, message: "Not due yet." };
  }

  const periodStart = contract.nextBillingAt;
  const periodEnd = cycleEnd(periodStart, contract);
  const taxAmount = percentOf(contract.amount, contract.taxRate);
  const occurrenceId = await newId();
  const dueAt = addDays(periodStart, contract.dueDays);

  try {
    await billingOccurrences.insertOne({
      _id: occurrenceId,
      businessId,
      contractId,
      periodStart,
      periodEnd,
      amount: contract.amount,
      taxAmount,
      total: contract.amount + taxAmount,
      status: "pending",
      saleId: null,
      dueAt,
      createdAt: new Date(),
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      await serviceContracts.updateOne(
        { _id: contractId, businessId },
        { $set: { nextBillingAt: periodEnd, updatedAt: new Date() } },
      );
      return {
        billed: false,
        retry: true,
        message: "This period was already generated; nothing was duplicated.",
      };
    }
    throw error;
  }

  try {
    const sale = await createSale({
      businessId,
      userId: actor.id,
      userRole: actor.role,
      customerId: contract.customerId,
      rawLines: [
        {
          productId: "",
          name: contract.title,
          qty: 1,
          unitPrice: contract.amount,
          taxRate: contract.taxRate,
          discount: 0,
        },
      ],
      paymentMethod: "credit",
      paidAmount: 0,
      notes: `Service billing for ${periodStart.toISOString().slice(0, 10)}`,
    });

    await billingOccurrences.updateOne(
      { _id: occurrenceId, businessId },
      { $set: { status: "invoiced", saleId: sale._id } },
    );
    await serviceContracts.updateOne(
      { _id: contractId, businessId },
      {
        $set: {
          lastBilledAt: new Date(),
          nextBillingAt: periodEnd,
          updatedAt: new Date(),
        },
      },
    );

    return {
      billed: true,
      message: `Invoice ${sale.invoiceNumber} generated for ${contract.title}.`,
    };
  } catch (error) {
    // The sale failed, so release the occurrence instead of holding a phantom bill.
    await billingOccurrences.deleteOne({ _id: occurrenceId, businessId });
    throw error;
  }
}

export async function billServiceNowAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const contractId = field(formData, "contractId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to run billing." };
    }

    const result = await billNextCycle(businessId, contractId, {
      id: user._id,
      role: user.role,
    });
    refresh(businessId);
    return result.billed ? { ok: true, message: result.message } : { error: result.message };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

/**
 * Catches up every missed period for all due contracts, capped at 24 cycles
 * each. Existing periods are skipped, so running it twice never double-charges.
 */
export async function billAllDueAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to run billing." };
    }

    const { serviceContracts } = await collections();
    const due = await serviceContracts
      .find({ businessId, status: "active", nextBillingAt: { $lte: new Date() } })
      .toArray();

    let invoices = 0;
    let skipped = 0;
    for (const contract of due) {
      for (let cycle = 0; cycle < 24; cycle += 1) {
        const result = await billNextCycle(businessId, contract._id, {
          id: user._id,
          role: user.role,
        });
        if (result.billed) {
          invoices += 1;
        } else if (result.retry) {
          skipped += 1;
        } else {
          break;
        }
      }
    }

    refresh(businessId);
    return {
      ok: true,
      message: `${invoices} invoice${invoices === 1 ? "" : "s"} generated for ${due.length} due contract${due.length === 1 ? "" : "s"}${skipped ? `; ${skipped} already-billed period${skipped === 1 ? "" : "s"} skipped` : ""}.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function updateServiceContractAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const contractId = field(formData, "contractId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to change contracts." };
    }

    const amount = toPaisa(optionalField(formData, "amount"));
    if (amount <= 0) return { error: "Enter a service amount greater than zero." };
    const intervalRaw = optionalField(formData, "interval");
    const interval = (INTERVALS as string[]).includes(intervalRaw)
      ? (intervalRaw as ServiceInterval)
      : "monthly";
    const customIntervalDays =
      interval === "custom"
        ? Math.max(1, Math.round(numberField(formData, "customIntervalDays", "Custom interval days", { min: 1, max: 366, fallback: 30 })))
        : null;

    const { serviceContracts } = await collections();
    const result = await serviceContracts.updateOne(
      { _id: contractId, businessId },
      {
        $set: {
          amount,
          taxRate: numberField(formData, "taxRate", "Tax rate", { min: 0, max: 100, fallback: 0 }),
          interval,
          customIntervalDays,
          dueDays: Math.max(0, Math.round(numberField(formData, "dueDays", "Due days", { min: 0, fallback: 7 }))),
          renewalNote: optionalField(formData, "renewalNote").slice(0, 240),
          updatedAt: new Date(),
        },
      },
    );
    if (result.matchedCount === 0) return { error: "Service contract not found." };

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "service_contract.update",
      targetType: "service_contract",
      targetId: contractId,
      meta: { amount, interval, customIntervalDays },
    });

    refresh(businessId);
    return { ok: true, message: "Contract updated. Future periods use the new terms." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function setServiceContractStatusAction(
  formData: FormData,
): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const contractId = String(formData.get("contractId") ?? "");
  const status = String(formData.get("status") ?? "");
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!canManageFinance(membership)) return;
  if (!["active", "paused", "ended"].includes(status)) return;

  const { serviceContracts } = await collections();
  await serviceContracts.updateOne(
    { _id: contractId, businessId },
    {
      $set: {
        status: status as "active" | "paused" | "ended",
        updatedAt: new Date(),
      },
    },
  );
  await recordAudit({
    actorUserId: user._id,
    actorRole: user.role,
    action: "service_contract.status",
    targetType: "service_contract",
    targetId: contractId,
    meta: { status },
  });
  refresh(businessId);
}
