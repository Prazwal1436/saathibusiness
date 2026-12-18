import "server-only";

import { collections, newId } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import type {
  AttendanceStatus,
  EmployeeDoc,
  LeaveRequestDoc,
  PayrollLine,
  PayrollRunDoc,
  SalaryAdvanceDoc,
  UserRole,
} from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { postPaymentInSession } from "@/server/payment-ledger";

async function ruleRate(
  businessId: string,
  codePrefix: string,
  at: Date,
): Promise<number> {
  const { taxRules } = await collections();
  const rule = await taxRules.findOne(
    {
      businessId,
      code: { $regex: `^${codePrefix}` },
      effectiveFrom: { $lte: at },
      $or: [{ effectiveTo: null }, { effectiveTo: { $gt: at } }],
    },
    { sort: { effectiveFrom: -1 } },
  );
  return rule?.rate ?? 0;
}

export interface CreateEmployeeInput {
  businessId: string;
  name: string;
  phone: string;
  email: string;
  pan: string;
  ssfNumber: string;
  designation: string;
  department: string;
  branchId: string | null;
  employmentType: EmployeeDoc["employmentType"];
  joinedAt: Date;
  baseSalary: number;
  allowances: number;
  overtimeRate: number;
  bankName: string;
  bankAccount: string;
  notes: string;
}

export async function createEmployee(input: CreateEmployeeInput): Promise<EmployeeDoc> {
  if (input.baseSalary < 0) throw new Error("Salary cannot be negative.");
  const { employees } = await collections();
  const now = new Date();
  const doc: EmployeeDoc = {
    _id: await newId(),
    businessId: input.businessId,
    userId: null,
    name: input.name,
    phone: input.phone,
    email: input.email,
    pan: input.pan,
    ssfNumber: input.ssfNumber,
    designation: input.designation,
    department: input.department,
    branchId: input.branchId,
    employmentType: input.employmentType,
    joinedAt: input.joinedAt,
    leftAt: null,
    baseSalary: Math.round(input.baseSalary),
    allowances: Math.round(input.allowances),
    overtimeRate: Math.round(input.overtimeRate),
    bankName: input.bankName,
    bankAccount: input.bankAccount,
    status: "active",
    notes: input.notes,
    createdAt: now,
    updatedAt: now,
  };
  await employees.insertOne(doc);
  return doc;
}

export async function setEmployeeStatus(input: {
  businessId: string;
  employeeId: string;
  status: "active" | "inactive";
}): Promise<void> {
  const { employees } = await collections();
  const result = await employees.updateOne(
    { _id: input.employeeId, businessId: input.businessId },
    {
      $set: {
        status: input.status,
        ...(input.status === "inactive" ? { leftAt: new Date() } : { leftAt: null }),
        updatedAt: new Date(),
      },
    },
  );
  if (result.matchedCount === 0) throw new Error("Employee not found.");
}

export async function recordAttendance(input: {
  businessId: string;
  employeeId: string;
  date: Date;
  status: AttendanceStatus;
  overtimeHours: number;
  note: string;
  userId: string;
}): Promise<void> {
  const { attendance } = await collections();
  const date = new Date(
    Date.UTC(input.date.getUTCFullYear(), input.date.getUTCMonth(), input.date.getUTCDate()),
  );
  await attendance.updateOne(
    { businessId: input.businessId, employeeId: input.employeeId, date },
    {
      $set: {
        status: input.status,
        overtimeHours: Math.max(0, input.overtimeHours),
        note: input.note,
        createdBy: input.userId,
      },
      $setOnInsert: { _id: await newId(), createdAt: new Date() },
    },
    { upsert: true },
  );
}

export async function requestLeave(input: {
  businessId: string;
  employeeId: string;
  fromDate: Date;
  toDate: Date;
  type: LeaveRequestDoc["type"];
  reason: string;
}): Promise<LeaveRequestDoc> {
  if (input.toDate < input.fromDate) throw new Error("The end date is before the start.");
  const days =
    Math.floor((input.toDate.getTime() - input.fromDate.getTime()) / 86_400_000) + 1;
  const { leaveRequests } = await collections();
  const doc: LeaveRequestDoc = {
    _id: await newId(),
    businessId: input.businessId,
    employeeId: input.employeeId,
    fromDate: input.fromDate,
    toDate: input.toDate,
    days,
    type: input.type,
    status: "pending",
    reason: input.reason,
    createdAt: new Date(),
    decidedAt: null,
    decidedBy: "",
  };
  await leaveRequests.insertOne(doc);
  return doc;
}

export async function decideLeave(input: {
  businessId: string;
  leaveId: string;
  approved: boolean;
  decidedBy: string;
  note: string;
}): Promise<void> {
  const { leaveRequests } = await collections();
  const result = await leaveRequests.updateOne(
    { _id: input.leaveId, businessId: input.businessId, status: "pending" },
    {
      $set: {
        status: input.approved ? "approved" : "rejected",
        decidedAt: new Date(),
        decidedBy: input.decidedBy,
        reason: input.note,
      },
    },
  );
  if (result.matchedCount === 0) throw new Error("Pending leave request not found.");
}

/** Salary advance: real cash out, recorded as an asset until payroll recovers it. */
export async function recordSalaryAdvance(input: {
  businessId: string;
  employeeId: string;
  amount: number;
  method: "cash" | "bank" | "qr" | "wallet" | "fonepay";
  note: string;
  userId: string;
  userRole: UserRole;
}): Promise<SalaryAdvanceDoc> {
  const amount = Math.round(input.amount);
  if (amount <= 0) throw new Error("Enter an amount greater than zero.");

  return withTransaction(async (session) => {
    const { employees, salaryAdvances } = await collections();
    const employee = await employees.findOne(
      { _id: input.employeeId, businessId: input.businessId, status: "active" },
      { session },
    );
    if (!employee) throw new Error("Active employee not found.");

    const result = await postPaymentInSession(
      {
        businessId: input.businessId,
        userId: input.userId,
        userRole: input.userRole,
        partyId: null,
        direction: "out",
        method: input.method,
        amount,
        debitLines: [{ code: ACCOUNT.staffAdvances, amount }],
        kind: "advance",
        referenceType: "manual",
        referenceId: employee._id,
        note: `Salary advance: ${employee.name}`,
      },
      session,
    );

    const now = new Date();
    const doc: SalaryAdvanceDoc = {
      _id: await newId(),
      businessId: input.businessId,
      employeeId: employee._id,
      employeeName: employee.name,
      amount,
      date: now,
      note: input.note,
      paymentId: result.payment._id,
      settledInRunId: null,
      createdAt: now,
      createdBy: input.userId,
    };
    await salaryAdvances.insertOne(doc, { session });
    return doc;
  });
}

export interface CreatePayrollRunInput {
  businessId: string;
  period: string;
  branchId: string | null;
  bonus: number;
  notes: string;
  userId: string;
  userRole: UserRole;
}

/**
 * Builds a draft payroll from active employees, attendance overtime and
 * outstanding advances. TDS/SSF rates come from the effective tax rules; with
 * no rule stored they are zero and the run shows that.
 */
export async function createPayrollRun(
  input: CreatePayrollRunInput,
): Promise<PayrollRunDoc> {
  if (!/^\d{4}-\d{2}$/.test(input.period)) {
    throw new Error("Choose a payroll month.");
  }
  const [year, month] = input.period.split("-").map(Number);
  const from = new Date(Date.UTC(year, month - 1, 1));
  const to = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

  const { attendance, employees, payrollRuns, salaryAdvances } = await collections();
  if (await payrollRuns.findOne({ businessId: input.businessId, period: input.period })) {
    throw new Error("Payroll for this month already exists. It cannot be posted twice.");
  }

  const staff = await employees
    .find({
      businessId: input.businessId,
      status: "active",
      ...(input.branchId ? { branchId: input.branchId } : {}),
    })
    .toArray();
  if (staff.length === 0) throw new Error("No active employees for this payroll.");

  const attendanceRows = await attendance
    .find({ businessId: input.businessId, date: { $gte: from, $lte: to } })
    .toArray();
  const overtimeByEmployee = new Map<string, number>();
  for (const row of attendanceRows) {
    overtimeByEmployee.set(
      row.employeeId,
      (overtimeByEmployee.get(row.employeeId) ?? 0) + row.overtimeHours,
    );
  }

  const advances = await salaryAdvances
    .find({ businessId: input.businessId, settledInRunId: null })
    .toArray();
  const advanceByEmployee = new Map<string, number>();
  for (const advance of advances) {
    advanceByEmployee.set(
      advance.employeeId,
      (advanceByEmployee.get(advance.employeeId) ?? 0) + advance.amount,
    );
  }

  const tdsRate = await ruleRate(input.businessId, "TDS-SALARY", to);
  const ssfEmployeeRate = await ruleRate(input.businessId, "SSF-EMPLOYEE", to);
  const ssfEmployerRate = await ruleRate(input.businessId, "SSF-EMPLOYER", to);
  const bonus = Math.max(0, Math.round(input.bonus));

  const lines: PayrollLine[] = staff.map((employee) => {
    const overtimeHours = overtimeByEmployee.get(employee._id) ?? 0;
    const overtimeAmount = Math.round(overtimeHours * employee.overtimeRate);
    const gross = employee.baseSalary + employee.allowances + overtimeAmount + bonus;
    const tds = Math.round((gross * tdsRate) / 100);
    const ssfEmployee = Math.round((gross * ssfEmployeeRate) / 100);
    const ssfEmployer = Math.round((gross * ssfEmployerRate) / 100);
    const advanceDeduction = Math.min(
      advanceByEmployee.get(employee._id) ?? 0,
      Math.max(0, gross - tds - ssfEmployee),
    );
    return {
      employeeId: employee._id,
      employeeName: employee.name,
      baseSalary: employee.baseSalary,
      allowances: employee.allowances,
      overtimeHours,
      overtimeAmount,
      bonus,
      gross,
      tds,
      ssfEmployee,
      ssfEmployer,
      advanceDeduction,
      otherDeduction: 0,
      net: gross - tds - ssfEmployee - advanceDeduction,
      paidAmount: 0,
      paymentId: null,
    };
  });

  const doc: PayrollRunDoc = {
    _id: await newId(),
    businessId: input.businessId,
    runNumber: `PR-${input.period}`,
    period: input.period,
    branchId: input.branchId,
    status: "draft",
    lines,
    totalGross: lines.reduce((sum, line) => sum + line.gross, 0),
    totalTds: lines.reduce((sum, line) => sum + line.tds, 0),
    totalSsf: lines.reduce((sum, line) => sum + line.ssfEmployee + line.ssfEmployer, 0),
    totalNet: lines.reduce((sum, line) => sum + line.net, 0),
    approvedBy: "",
    approvedAt: null,
    paidAt: null,
    notes: input.notes,
    createdAt: new Date(),
    createdBy: input.userId,
  };
  await payrollRuns.insertOne(doc);
  return doc;
}

/** Posts the payroll accrual and locks the run. */
export async function approvePayrollRun(input: {
  businessId: string;
  runId: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  await withTransaction(async (session) => {
    const { payrollRuns, salaryAdvances } = await collections();
    const run = await payrollRuns.findOne(
      { _id: input.runId, businessId: input.businessId, status: "draft" },
      { session },
    );
    if (!run) throw new Error("Draft payroll not found.");

    const employerSsf = run.lines.reduce((sum, line) => sum + line.ssfEmployer, 0);
    const advanceTotal = run.lines.reduce((sum, line) => sum + line.advanceDeduction, 0);

    await ensureChartOfAccounts(input.businessId, session);
    await postJournal(
      {
        businessId: input.businessId,
        date: new Date(),
        memo: `Payroll ${run.period} accrual`,
        sourceType: "expense",
        sourceId: run._id,
        lines: [
          { code: ACCOUNT.payrollExpense, debit: run.totalGross + employerSsf },
          { code: ACCOUNT.staffPayable, credit: run.totalNet },
          ...(run.totalTds > 0
            ? [{ code: ACCOUNT.tdsPayable, credit: run.totalTds }]
            : []),
          ...(run.totalSsf > 0
            ? [{ code: ACCOUNT.ssfPayable, credit: run.totalSsf }]
            : []),
          ...(advanceTotal > 0
            ? [{ code: ACCOUNT.staffAdvances, credit: advanceTotal }]
            : []),
        ],
      },
      session,
    );

    const now = new Date();
    await payrollRuns.updateOne(
      { _id: run._id, businessId: input.businessId },
      { $set: { status: "approved", approvedBy: input.userId, approvedAt: now } },
      { session },
    );

    if (advanceTotal > 0) {
      await salaryAdvances.updateMany(
        {
          businessId: input.businessId,
          employeeId: { $in: run.lines.map((line) => line.employeeId) },
          settledInRunId: null,
        },
        { $set: { settledInRunId: run._id } },
        { session },
      );
    }

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "payroll.approve",
      targetType: "payroll_run",
      targetId: run._id,
      meta: { period: run.period, totalNet: run.totalNet, totalTds: run.totalTds },
      session,
    });
  });
}

/** Pays net salaries from one tender account and closes the run. */
export async function payPayrollRun(input: {
  businessId: string;
  runId: string;
  method: "cash" | "bank" | "qr" | "wallet" | "fonepay";
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  await withTransaction(async (session) => {
    const { payrollRuns } = await collections();
    const run = await payrollRuns.findOne(
      { _id: input.runId, businessId: input.businessId, status: "approved" },
      { session },
    );
    if (!run) throw new Error("Approved payroll not found.");

    if (run.totalNet > 0) {
      await postPaymentInSession(
        {
          businessId: input.businessId,
          userId: input.userId,
          userRole: input.userRole,
          partyId: null,
          direction: "out",
          method: input.method,
          amount: run.totalNet,
          debitLines: [{ code: ACCOUNT.staffPayable, amount: run.totalNet }],
          kind: "payment",
          referenceType: "manual",
          referenceId: run._id,
          note: `Salary payment ${run.period}`,
        },
        session,
      );
    }

    const now = new Date();
    await payrollRuns.updateOne(
      { _id: run._id, businessId: input.businessId },
      { $set: { status: "paid", paidAt: now } },
      { session },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "payroll.pay",
      targetType: "payroll_run",
      targetId: run._id,
      meta: { period: run.period, totalNet: run.totalNet, method: input.method },
      session,
    });
  });
}
