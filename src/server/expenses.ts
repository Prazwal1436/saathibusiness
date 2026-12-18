import "server-only";

import { collections, newId } from "@/lib/collections";
import { addInterval } from "@/lib/dates";
import { withTransaction } from "@/lib/db";
import type {
  ExpenseDoc,
  RecurringExpenseDoc,
  RecurringExpenseFrequency,
  UserRole,
} from "@/lib/types";
import { ACCOUNT } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { postPaymentInSession } from "@/server/payment-ledger";

/** Expenses at or above this amount need approval (NPR 10,000). */
export const EXPENSE_APPROVAL_THRESHOLD = 1_000_000;

export interface RecordExpenseInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  branchId: string | null;
  category: string;
  description: string;
  amount: number;
  method: ExpenseDoc["method"];
  date: Date;
  projectId: string | null;
  orderId: string | null;
  receiptReference: string;
  recurringTemplateId?: string | null;
}

/**
 * Records one expense. Small ones post immediately through the shared payment
 * ledger (one numbered payment + one expense journal); large ones wait for
 * approval and post nothing until approved.
 */
export async function recordExpense(input: RecordExpenseInput): Promise<ExpenseDoc> {
  const amount = Math.round(input.amount);
  if (amount <= 0) throw new Error("Enter an amount greater than zero.");

  return withTransaction(async (session) => {
    const { expenses, projects } = await collections();
    const needsApproval = amount >= EXPENSE_APPROVAL_THRESHOLD;
    const expenseId = await newId();
    const now = new Date();

    let paymentId: string | null = null;
    if (!needsApproval) {
      const result = await postPaymentInSession(
        {
          businessId: input.businessId,
          userId: input.userId,
          userRole: input.userRole,
          partyId: null,
          direction: "out",
          method: input.method,
          amount,
          kind: "expense",
          referenceType: "manual",
          referenceId: expenseId,
          expenseAccountCode: ACCOUNT.expenses,
          note: `${input.category}: ${input.description}`.slice(0, 200),
          date: input.date,
        },
        session,
      );
      paymentId = result.payment._id;
    }

    const doc: ExpenseDoc = {
      _id: expenseId,
      businessId: input.businessId,
      branchId: input.branchId,
      category: input.category,
      description: input.description,
      amount,
      method: input.method,
      date: input.date,
      projectId: input.projectId,
      orderId: input.orderId,
      receiptReference: input.receiptReference,
      status: needsApproval ? "pending_approval" : "posted",
      approvedBy: needsApproval ? "" : "auto",
      approvedAt: needsApproval ? null : now,
      rejectionReason: "",
      recurringTemplateId: input.recurringTemplateId ?? null,
      paymentId,
      createdAt: now,
      createdBy: input.userId,
    };
    await expenses.insertOne(doc, { session });

    if (input.projectId) {
      await projects.updateOne(
        { _id: input.projectId, businessId: input.businessId },
        {
          $push: {
            expenses: {
              expenseId,
              at: input.date,
              description: input.description,
              amount,
              method: input.method,
              recordedBy: input.userId,
            },
          },
          $inc: { expenseTotal: amount },
          $set: { updatedAt: now },
        },
        { session },
      );
    }

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: needsApproval ? "expense.submit" : "expense.post",
      targetType: "expense",
      targetId: expenseId,
      meta: { category: input.category, amount, method: input.method, paymentId },
      session,
    });

    return doc;
  });
}

export async function approveExpense(input: {
  businessId: string;
  expenseId: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  await withTransaction(async (session) => {
    const { expenses } = await collections();
    const expense = await expenses.findOne(
      { _id: input.expenseId, businessId: input.businessId, status: "pending_approval" },
      { session },
    );
    if (!expense) throw new Error("Pending expense not found.");

    const result = await postPaymentInSession(
      {
        businessId: input.businessId,
        userId: input.userId,
        userRole: input.userRole,
        partyId: null,
        direction: "out",
        method: expense.method,
        amount: expense.amount,
        kind: "expense",
        referenceType: "manual",
        referenceId: expense._id,
        expenseAccountCode: ACCOUNT.expenses,
        note: `${expense.category}: ${expense.description}`.slice(0, 200),
        date: expense.date,
      },
      session,
    );

    const now = new Date();
    await expenses.updateOne(
      { _id: expense._id, businessId: input.businessId },
      {
        $set: {
          status: "posted",
          approvedBy: input.userId,
          approvedAt: now,
          paymentId: result.payment._id,
        },
      },
      { session },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "expense.approve",
      targetType: "expense",
      targetId: expense._id,
      meta: { amount: expense.amount, paymentId: result.payment._id },
      session,
    });
  });
}

export async function rejectExpense(input: {
  businessId: string;
  expenseId: string;
  userId: string;
  userRole: UserRole;
  reason: string;
}): Promise<void> {
  const { expenses } = await collections();
  const result = await expenses.updateOne(
    { _id: input.expenseId, businessId: input.businessId, status: "pending_approval" },
    {
      $set: {
        status: "rejected",
        rejectionReason: input.reason,
        approvedBy: input.userId,
        approvedAt: new Date(),
      },
    },
  );
  if (result.matchedCount === 0) throw new Error("Pending expense not found.");

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "expense.reject",
    targetType: "expense",
    targetId: input.expenseId,
    meta: { reason: input.reason },
  });
}

export interface CreateRecurringExpenseInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  branchId: string | null;
  category: string;
  description: string;
  amount: number;
  method: RecurringExpenseDoc["method"];
  frequency: RecurringExpenseFrequency;
  nextDueAt: Date;
}

export async function createRecurringExpense(
  input: CreateRecurringExpenseInput,
): Promise<RecurringExpenseDoc> {
  if (input.amount <= 0) throw new Error("Enter an amount greater than zero.");
  const { recurringExpenses } = await collections();
  const now = new Date();
  const doc: RecurringExpenseDoc = {
    _id: await newId(),
    businessId: input.businessId,
    branchId: input.branchId,
    category: input.category,
    description: input.description,
    amount: Math.round(input.amount),
    method: input.method,
    frequency: input.frequency,
    nextDueAt: input.nextDueAt,
    active: true,
    createdAt: now,
    updatedAt: now,
    createdBy: input.userId,
  };
  await recurringExpenses.insertOne(doc);
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "recurring_expense.create",
    targetType: "recurring_expense",
    targetId: doc._id,
    meta: { category: doc.category, amount: doc.amount, frequency: doc.frequency },
  });
  return doc;
}

/**
 * Posts every due template once and advances it. A template that is several
 * periods behind is caught up one period at a time, capped to avoid runaway
 * backfilling.
 */
export async function postDueRecurringExpenses(input: {
  businessId: string;
  userId: string;
  userRole: UserRole;
}): Promise<{ posted: number; pending: number }> {
  const { recurringExpenses } = await collections();
  const due = await recurringExpenses
    .find({ businessId: input.businessId, active: true, nextDueAt: { $lte: new Date() } })
    .toArray();

  let posted = 0;
  let pending = 0;

  for (const template of due) {
    for (let cycle = 0; cycle < 12; cycle += 1) {
      if (template.nextDueAt > new Date()) break;

      const expense = await recordExpense({
        businessId: input.businessId,
        userId: input.userId,
        userRole: input.userRole,
        branchId: template.branchId,
        category: template.category,
        description: template.description,
        amount: template.amount,
        method: template.method,
        date: template.nextDueAt,
        projectId: null,
        orderId: null,
        receiptReference: "Recurring expense",
        recurringTemplateId: template._id,
      });
      if (expense.status === "posted") posted += 1;
      else pending += 1;

      const next = addInterval(
        template.nextDueAt,
        template.frequency === "weekly"
          ? "weekly"
          : template.frequency === "monthly"
            ? "monthly"
            : template.frequency === "quarterly"
              ? "quarterly"
              : "yearly",
      );
      template.nextDueAt = next;
      await recurringExpenses.updateOne(
        { _id: template._id, businessId: input.businessId },
        { $set: { nextDueAt: next, updatedAt: new Date() } },
      );
    }
  }

  return { posted, pending };
}

export async function toggleRecurringExpense(input: {
  businessId: string;
  templateId: string;
  active: boolean;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { recurringExpenses } = await collections();
  await recurringExpenses.updateOne(
    { _id: input.templateId, businessId: input.businessId },
    { $set: { active: input.active, updatedAt: new Date() } },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: input.active ? "recurring_expense.resume" : "recurring_expense.pause",
    targetType: "recurring_expense",
    targetId: input.templateId,
  });
}
