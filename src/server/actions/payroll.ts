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
import type { AttendanceStatus, LeaveRequestDoc } from "@/lib/types";
import {
  canManageFinance,
  canOverride,
  hasBusinessPermission,
  requireBusinessAccess,
} from "@/server/auth";
import {
  approvePayrollRun,
  createEmployee,
  createPayrollRun,
  decideLeave,
  payPayrollRun,
  recordAttendance,
  recordSalaryAdvance,
  requestLeave,
  setEmployeeStatus,
} from "@/server/payroll";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}/staff`);
  revalidatePath(`/business/${businessId}/books`);
  revalidatePath(`/business/${businessId}/reports`);
}

function parseDate(raw: string, fallback = new Date()): Date {
  if (!raw) return fallback;
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
  return date;
}

export async function createEmployeeAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { membership } = await requireBusinessAccess(businessId);
    if (
      !hasBusinessPermission(membership, "payroll") &&
      !canManageFinance(membership)
    ) {
      return { error: "You do not have permission to manage staff." };
    }

    const typeRaw = optionalField(formData, "employmentType");
    const employmentType = (
      ["full_time", "part_time", "contract", "daily"] as const
    ).includes(typeRaw as "full_time")
      ? (typeRaw as "full_time" | "part_time" | "contract" | "daily")
      : "full_time";

    const doc = await createEmployee({
      businessId,
      name: field(formData, "name", { min: 2, max: 100 }),
      phone: optionalField(formData, "phone").slice(0, 30),
      email: optionalField(formData, "email").slice(0, 120),
      pan: optionalField(formData, "pan").slice(0, 40),
      ssfNumber: optionalField(formData, "ssfNumber").slice(0, 40),
      designation: optionalField(formData, "designation").slice(0, 80),
      department: optionalField(formData, "department").slice(0, 80),
      branchId: optionalField(formData, "branchId") || null,
      employmentType,
      joinedAt: parseDate(optionalField(formData, "joinedAt")),
      baseSalary: toPaisa(optionalField(formData, "baseSalary")),
      allowances: toPaisa(optionalField(formData, "allowances")),
      overtimeRate: toPaisa(optionalField(formData, "overtimeRate")),
      bankName: optionalField(formData, "bankName").slice(0, 80),
      bankAccount: optionalField(formData, "bankAccount").slice(0, 60),
      notes: optionalField(formData, "notes").slice(0, 300),
    });

    refresh(businessId);
    return { ok: true, message: `${doc.name} added to staff.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function setEmployeeStatusAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const employeeId = String(formData.get("employeeId") ?? "");
  const status = formData.get("status") === "active" ? "active" : "inactive";
  const { membership } = await requireBusinessAccess(businessId);
  if (!hasBusinessPermission(membership, "payroll") && !canManageFinance(membership)) return;

  await setEmployeeStatus({ businessId, employeeId, status });
  refresh(businessId);
}

export async function recordAttendanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (
      !hasBusinessPermission(membership, "payroll") &&
      !canManageFinance(membership)
    ) {
      return { error: "You do not have permission to mark attendance." };
    }

    const statusRaw = optionalField(formData, "status");
    const status: AttendanceStatus = (
      ["present", "absent", "half_day", "leave", "holiday"] as const
    ).includes(statusRaw as "present")
      ? (statusRaw as AttendanceStatus)
      : "present";

    await recordAttendance({
      businessId,
      employeeId: field(formData, "employeeId"),
      date: parseDate(optionalField(formData, "date")),
      status,
      overtimeHours: numberField(formData, "overtimeHours", "Overtime", {
        min: 0,
        max: 24,
        fallback: 0,
      }),
      note: optionalField(formData, "note").slice(0, 200),
      userId: user._id,
    });

    refresh(businessId);
    return { ok: true, message: "Attendance saved." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function requestLeaveAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { membership } = await requireBusinessAccess(businessId);
    if (
      !hasBusinessPermission(membership, "payroll") &&
      !canManageFinance(membership)
    ) {
      return { error: "You do not have permission to record leave." };
    }

    const typeRaw = optionalField(formData, "type");
    const type: LeaveRequestDoc["type"] = (
      ["paid", "unpaid", "sick", "other"] as const
    ).includes(typeRaw as "paid")
      ? (typeRaw as LeaveRequestDoc["type"])
      : "paid";

    const doc = await requestLeave({
      businessId,
      employeeId: field(formData, "employeeId"),
      fromDate: parseDate(optionalField(formData, "fromDate")),
      toDate: parseDate(optionalField(formData, "toDate")),
      type,
      reason: optionalField(formData, "reason").slice(0, 300),
    });

    refresh(businessId);
    return { ok: true, message: `Leave request for ${doc.days} day(s) recorded.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function decideLeaveAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const leaveId = String(formData.get("leaveId") ?? "");
  const approved = formData.get("decision") === "approve";
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!hasBusinessPermission(membership, "payroll") && !canManageFinance(membership)) return;

  await decideLeave({
    businessId,
    leaveId,
    approved,
    decidedBy: user._id,
    note: String(formData.get("note") ?? "").slice(0, 300),
  });
  refresh(businessId);
}

export async function recordAdvanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to pay advances." };
    }

    const methodRaw = optionalField(formData, "method");
    const method = (["cash", "bank", "qr", "wallet", "fonepay"] as const).includes(
      methodRaw as "cash",
    )
      ? (methodRaw as "cash" | "bank" | "qr" | "wallet" | "fonepay")
      : "cash";

    const doc = await recordSalaryAdvance({
      businessId,
      employeeId: field(formData, "employeeId"),
      amount: toPaisa(optionalField(formData, "amount")),
      method,
      note: optionalField(formData, "note").slice(0, 200),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: `Advance of ${(doc.amount / 100).toFixed(2)} recorded.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function createPayrollRunAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageFinance(membership)) {
      return { error: "You do not have permission to run payroll." };
    }

    const run = await createPayrollRun({
      businessId,
      period: field(formData, "period", { min: 7, max: 7 }),
      branchId: optionalField(formData, "branchId") || null,
      bonus: toPaisa(optionalField(formData, "bonus")),
      notes: optionalField(formData, "notes").slice(0, 300),
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return {
      ok: true,
      message: `Draft payroll ${run.runNumber} created for ${run.lines.length} staff.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function approvePayrollAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const runId = field(formData, "runId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can approve payroll." };
    }

    await approvePayrollRun({ businessId, runId, userId: user._id, userRole: user.role });
    refresh(businessId);
    return { ok: true, message: "Payroll approved and accrued in the books." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function payPayrollAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const runId = field(formData, "runId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canOverride(membership)) {
      return { error: "Only confidential financial access can pay payroll." };
    }

    const methodRaw = optionalField(formData, "method");
    const method = (["cash", "bank", "qr", "wallet", "fonepay"] as const).includes(
      methodRaw as "cash",
    )
      ? (methodRaw as "cash" | "bank" | "qr" | "wallet" | "fonepay")
      : "cash";

    await payPayrollRun({ businessId, runId, method, userId: user._id, userRole: user.role });
    refresh(businessId);
    return { ok: true, message: "Salaries paid and staff payable cleared." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
