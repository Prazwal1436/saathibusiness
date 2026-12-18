import { Suspense } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import {
  Badge,
  EmptyState,
  SectionCard,
  StatCard,
  type BadgeTone,
} from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import {
  canManageFinance,
  canOverride,
  hasBusinessPermission,
  requireBusinessAccess,
} from "@/server/auth";
import {
  approvePayrollAction,
  createEmployeeAction,
  createPayrollRunAction,
  decideLeaveAction,
  payPayrollAction,
  recordAdvanceAction,
  recordAttendanceAction,
  requestLeaveAction,
  setEmployeeStatusAction,
} from "@/server/actions/payroll";

export default function StaffPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Staff params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const runTone: Record<string, BadgeTone> = {
  draft: "neutral",
  approved: "sky",
  paid: "brand",
};

const leaveTone: Record<string, BadgeTone> = {
  pending: "amber",
  approved: "brand",
  rejected: "red",
};

async function Staff({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);
  const canManage =
    hasBusinessPermission(membership, "payroll") || canManageFinance(membership);
  const canApprove = canOverride(membership);

  const {
    attendance,
    branches,
    employees,
    leaveRequests,
    payrollRuns,
    salaryAdvances,
    taxRules,
  } = await collections();
  const [
    employeeDocs,
    recentAttendance,
    leaveDocs,
    advanceDocs,
    runDocs,
    branchDocs,
    ruleDocs,
  ] = await Promise.all([
    employees.find({ businessId }).sort({ status: 1, name: 1 }).limit(500).toArray(),
    attendance.find({ businessId }).sort({ date: -1 }).limit(30).toArray(),
    leaveRequests.find({ businessId }).sort({ createdAt: -1 }).limit(30).toArray(),
    salaryAdvances.find({ businessId, settledInRunId: null }).sort({ date: -1 }).limit(100).toArray(),
    payrollRuns.find({ businessId }).sort({ period: -1 }).limit(24).toArray(),
    branches.find({ businessId }).sort({ isMain: -1, name: 1 }).toArray(),
    taxRules.find({ businessId }).sort({ effectiveFrom: -1 }).limit(100).toArray(),
  ]);

  const activeStaff = employeeDocs.filter((employee) => employee.status === "active");
  const monthlyBasic = activeStaff.reduce(
    (sum, employee) => sum + employee.baseSalary + employee.allowances,
    0,
  );
  const advancesOutstanding = advanceDocs.reduce((sum, advance) => sum + advance.amount, 0);
  const employeeName = (id: string) =>
    employeeDocs.find((employee) => employee._id === id)?.name ?? "Former staff";
  const hasSalaryRules = ruleDocs.some(
    (rule) => rule.code.startsWith("TDS-SALARY") || rule.code.startsWith("SSF-"),
  );

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Staff
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Staff &amp; payroll{" "}
          <span className="font-np text-[18px] font-bold text-ink-500">कर्मचारी व्यवस्थापन</span>
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Attendance, advances and monthly payroll with deductions from your verified tax rules.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active staff" value={activeStaff.length} hint={`${employeeDocs.length} profiles`} icon="users" />
        <StatCard label="Monthly basic" value={formatPaisa(monthlyBasic)} hint="Salary + allowances" icon="wallet" tone="gold" />
        <StatCard label="Advances out" value={formatPaisa(advancesOutstanding)} hint="To recover from salary" icon="banknote" tone="sky" />
        <StatCard label="Payroll runs" value={runDocs.length} hint={runDocs[0] ? `Latest ${runDocs[0].period}` : "None yet"} icon="calendar" tone="violet" />
      </div>

      {!hasSalaryRules && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[10.5px] font-semibold leading-relaxed text-amber-800">
          No salary TDS or SSF rate is stored. Payroll will use 0% deductions until an
          accountant adds verified rules (codes starting TDS-SALARY, SSF-EMPLOYEE,
          SSF-EMPLOYER) under Tax rules.
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-4">
          <SectionCard title="Staff" description="Profiles, pay basis and status." action={<Badge tone="neutral">{employeeDocs.length}</Badge>}>
            {employeeDocs.length === 0 ? (
              <EmptyState icon="users" title="No staff yet" body="Add the first employee with the form beside this card." />
            ) : (
              <ul className="divide-y divide-line/70">
                {employeeDocs.map((employee) => (
                  <li key={employee._id} className="flex flex-wrap items-center gap-2 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink-900">
                        {employee.name}
                        <Badge tone={employee.status === "active" ? "brand" : "neutral"}>{employee.status}</Badge>
                      </p>
                      <p className="truncate text-[9px] font-semibold text-ink-400">
                        {employee.designation || "Staff"}
                        {employee.department ? ` · ${employee.department}` : ""}
                        {employee.pan ? ` · PAN ${employee.pan}` : ""}
                        {employee.ssfNumber ? ` · SSF ${employee.ssfNumber}` : ""}
                      </p>
                    </div>
                    <span className="text-[10.5px] font-extrabold text-ink-800">{formatPaisa(employee.baseSalary)}</span>
                    {canManage && (
                      <form action={setEmployeeStatusAction}>
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="employeeId" value={employee._id} />
                        <input type="hidden" name="status" value={employee.status === "active" ? "inactive" : "active"} />
                        <button type="submit" className="rounded-lg border border-line bg-white px-2 py-1 text-[8.5px] font-bold text-ink-500 hover:text-ink-900">
                          {employee.status === "active" ? "Deactivate" : "Reactivate"}
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Payroll runs" description="Draft → approved (accrued) → paid. One run per month.">
            {runDocs.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No payroll prepared yet.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {runDocs.map((run) => (
                  <li key={run._id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink-900">
                          {run.period} · {run.runNumber}
                          <Badge tone={runTone[run.status] ?? "neutral"}>{run.status}</Badge>
                        </p>
                        <p className="text-[9px] font-semibold text-ink-400">
                          {run.lines.length} staff · gross {formatPaisa(run.totalGross)} · TDS {formatPaisa(run.totalTds)} · SSF {formatPaisa(run.totalSsf)}
                        </p>
                      </div>
                      <span className="text-[11px] font-extrabold text-ink-800">{formatPaisa(run.totalNet)}</span>
                    </div>

                    {canApprove && run.status === "draft" && (
                      <ActionForm action={approvePayrollAction} submitLabel="Approve & accrue" className="space-y-0" submitClassName="!px-2.5 !py-1.5 !text-[9px]">
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="runId" value={run._id} />
                      </ActionForm>
                    )}
                    {canApprove && run.status === "approved" && (
                      <ActionForm action={payPayrollAction} submitLabel="Pay salaries" className="flex items-end gap-2" submitClassName="!px-2.5 !py-1.5 !text-[9px]">
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="runId" value={run._id} />
                        <select name="method" defaultValue="cash" className={inputClass}>
                          <option value="cash">Cash</option>
                          <option value="bank">Bank</option>
                          <option value="qr">QR</option>
                          <option value="wallet">Wallet</option>
                          <option value="fonepay">Fonepay</option>
                        </select>
                      </ActionForm>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Recent attendance" description="Overtime feeds the next payroll.">
            {recentAttendance.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No attendance marked.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {recentAttendance.slice(0, 10).map((row) => (
                  <li key={row._id} className="flex items-center gap-2 py-1.5 first:pt-0 last:pb-0">
                    <span className="min-w-0 flex-1 truncate text-[10px] font-bold text-ink-800">{employeeName(row.employeeId)}</span>
                    <span className="text-[8.5px] font-semibold text-ink-400">{formatDate(row.date)}</span>
                    <Badge tone={row.status === "present" ? "brand" : row.status === "leave" ? "sky" : "amber"}>{row.status.replace(/_/g, " ")}</Badge>
                    {row.overtimeHours > 0 && <span className="text-[8.5px] font-bold text-ink-500">+{row.overtimeHours}h OT</span>}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Leave requests" description="Pending requests need a decision.">
            {leaveDocs.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No leave requests.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {leaveDocs.slice(0, 10).map((leave) => (
                  <li key={leave._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10px] font-bold text-ink-800">
                        {employeeName(leave.employeeId)} · {leave.days} day{leave.days === 1 ? "" : "s"} · {leave.type}
                      </p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {formatDate(leave.fromDate)} – {formatDate(leave.toDate)}
                        {leave.reason ? ` · ${leave.reason}` : ""}
                      </p>
                    </div>
                    <Badge tone={leaveTone[leave.status] ?? "neutral"}>{leave.status}</Badge>
                    {canManage && leave.status === "pending" && (
                      <form action={decideLeaveAction} className="flex items-center gap-1">
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="leaveId" value={leave._id} />
                        <select name="decision" defaultValue="approve" className="h-7 rounded-lg border border-line bg-white px-1.5 text-[8.5px] font-bold text-ink-600">
                          <option value="approve">Approve</option>
                          <option value="reject">Reject</option>
                        </select>
                        <button type="submit" className="rounded-lg border border-line bg-white px-2 py-1 text-[8.5px] font-bold text-ink-500 hover:text-ink-900">Save</button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4">
          {canManage ? (
            <>
              <SectionCard title="Add employee" description="Salary is a monthly amount.">
                <ActionForm action={createEmployeeAction} submitLabel="Add employee" pendingLabel="Saving…">
                  <input type="hidden" name="businessId" value={businessId} />
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="col-span-2 block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Name</span>
                      <input name="name" required placeholder="Ramesh Thapa" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Phone</span>
                      <input name="phone" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">PAN</span>
                      <input name="pan" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">SSF number</span>
                      <input name="ssfNumber" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Designation</span>
                      <input name="designation" placeholder="Cashier" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Base salary</span>
                      <input name="baseSalary" type="number" min="0" step="0.01" required className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Allowances</span>
                      <input name="allowances" type="number" min="0" step="0.01" defaultValue="0" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Overtime / hour</span>
                      <input name="overtimeRate" type="number" min="0" step="0.01" defaultValue="0" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Joined</span>
                      <input name="joinedAt" type="date" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Branch</span>
                      <select name="branchId" defaultValue="" className={inputClass}>
                        <option value="">Head office</option>
                        {branchDocs.map((branch) => (
                          <option key={branch._id} value={branch._id}>{branch.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Employment</span>
                      <select name="employmentType" defaultValue="full_time" className={inputClass}>
                        <option value="full_time">Full time</option>
                        <option value="part_time">Part time</option>
                        <option value="contract">Contract</option>
                        <option value="daily">Daily wage</option>
                      </select>
                    </label>
                  </div>
                </ActionForm>
              </SectionCard>

              <SectionCard title="Attendance" description="One row per employee per day; re-marking updates it.">
                <ActionForm action={recordAttendanceAction} submitLabel="Save attendance" pendingLabel="Saving…">
                  <input type="hidden" name="businessId" value={businessId} />
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Employee</span>
                    <select name="employeeId" required className={inputClass}>
                      {activeStaff.map((employee) => (
                        <option key={employee._id} value={employee._id}>{employee.name}</option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Date</span>
                      <input name="date" type="date" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Status</span>
                      <select name="status" defaultValue="present" className={inputClass}>
                        <option value="present">Present</option>
                        <option value="absent">Absent</option>
                        <option value="half_day">Half day</option>
                        <option value="leave">Leave</option>
                        <option value="holiday">Holiday</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Overtime hours</span>
                      <input name="overtimeHours" type="number" min="0" max="24" step="0.25" defaultValue="0" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Note</span>
                      <input name="note" maxLength={200} className={inputClass} />
                    </label>
                  </div>
                </ActionForm>
              </SectionCard>

              <SectionCard title="Salary advance" description="Cash out now, recovered from the next payroll.">
                <ActionForm action={recordAdvanceAction} submitLabel="Pay advance" pendingLabel="Saving…">
                  <input type="hidden" name="businessId" value={businessId} />
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="col-span-2 block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Employee</span>
                      <select name="employeeId" required className={inputClass}>
                        {activeStaff.map((employee) => (
                          <option key={employee._id} value={employee._id}>{employee.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Amount</span>
                      <input name="amount" type="number" min="0.01" step="0.01" required className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Paid by</span>
                      <select name="method" defaultValue="cash" className={inputClass}>
                        <option value="cash">Cash</option>
                        <option value="bank">Bank</option>
                        <option value="qr">QR</option>
                        <option value="wallet">Wallet</option>
                        <option value="fonepay">Fonepay</option>
                      </select>
                    </label>
                  </div>
                </ActionForm>
              </SectionCard>

              <SectionCard title="Prepare payroll" description="Uses attendance overtime and outstanding advances.">
                <ActionForm action={createPayrollRunAction} submitLabel="Create draft" pendingLabel="Calculating…">
                  <input type="hidden" name="businessId" value={businessId} />
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Month</span>
                      <input name="period" type="month" required className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Bonus (all)</span>
                      <input name="bonus" type="number" min="0" step="0.01" defaultValue="0" className={inputClass} />
                    </label>
                    <label className="col-span-2 block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Branch</span>
                      <select name="branchId" defaultValue="" className={inputClass}>
                        <option value="">All branches</option>
                        {branchDocs.map((branch) => (
                          <option key={branch._id} value={branch._id}>{branch.name}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                </ActionForm>
              </SectionCard>

              <SectionCard title="Leave request" description="Days are calculated from the dates.">
                <ActionForm action={requestLeaveAction} submitLabel="Record leave" pendingLabel="Saving…">
                  <input type="hidden" name="businessId" value={businessId} />
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Employee</span>
                    <select name="employeeId" required className={inputClass}>
                      {activeStaff.map((employee) => (
                        <option key={employee._id} value={employee._id}>{employee.name}</option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">From</span>
                      <input name="fromDate" type="date" required className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">To</span>
                      <input name="toDate" type="date" required className={inputClass} />
                    </label>
                    <label className="grid-cols-2 col-span-2 block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Type</span>
                      <select name="type" defaultValue="paid" className={inputClass}>
                        <option value="paid">Paid</option>
                        <option value="unpaid">Unpaid</option>
                        <option value="sick">Sick</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                  </div>
                  <input name="reason" maxLength={300} placeholder="Reason" className={inputClass} />
                </ActionForm>
              </SectionCard>
            </>
          ) : (
            <SectionCard title="Restricted" description="Payroll needs staff permission or finance access.">
              <p className="text-[10.5px] text-ink-400">
                Ask the owner to grant Payroll or Financials access.
              </p>
            </SectionCard>
          )}
        </div>
      </div>
    </div>
  );
}
