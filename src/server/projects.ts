import "server-only";

import { collections, newId } from "@/lib/collections";
import type {
  ProjectDoc,
  ProjectExpense,
  ProjectMilestone,
  ProjectStatus,
  UserRole,
} from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { createSale } from "@/server/sales";
import { nextSequence } from "@/server/sequences";

function tenderAccount(method: ProjectExpense["method"]): string {
  if (method === "cash") return ACCOUNT.cash;
  if (method === "wallet") return ACCOUNT.wallet;
  return ACCOUNT.bank;
}

export interface CreateProjectInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  name: string;
  customerId: string | null;
  contractValue: number;
  budget: number;
  startDate: Date | null;
  endDate: Date | null;
  deliverables: string;
  assignedStaff: string;
  notes: string;
  milestones: { name: string; amount: number; dueDate: Date | null }[];
}

export async function createProject(input: CreateProjectInput): Promise<ProjectDoc> {
  if (input.contractValue < 0) throw new Error("Contract value cannot be negative.");
  const { parties, projects } = await collections();

  let customer = null;
  if (input.customerId) {
    customer = await parties.findOne({
      _id: input.customerId,
      businessId: input.businessId,
    });
    if (!customer) throw new Error("Customer not found in this business.");
  }

  const now = new Date();
  const year = now.getFullYear();
  const sequence = await nextSequence(input.businessId, `project:${year}`);

  const milestones: ProjectMilestone[] = [];
  for (const milestone of input.milestones) {
    if (!milestone.name && milestone.amount <= 0) continue;
    milestones.push({
      milestoneId: await newId(),
      name: milestone.name || "Milestone",
      amount: Math.max(0, Math.round(milestone.amount)),
      dueDate: milestone.dueDate,
      status: "pending",
      approvedAt: null,
      approvedBy: "",
      invoiceId: null,
      note: "",
    });
  }

  const doc: ProjectDoc = {
    _id: await newId(),
    businessId: input.businessId,
    projectNumber: `PRJ-${year}-${String(sequence).padStart(4, "0")}`,
    name: input.name,
    customerId: customer?._id ?? null,
    customerName: customer?.name ?? "Internal project",
    contractValue: Math.max(0, Math.round(input.contractValue)),
    budget: Math.max(0, Math.round(input.budget)),
    startDate: input.startDate,
    endDate: input.endDate,
    status: "planning",
    progress: 0,
    deliverables: input.deliverables,
    assignedStaff: input.assignedStaff,
    milestones,
    expenses: [],
    invoicedAmount: 0,
    expenseTotal: 0,
    notes: input.notes,
    createdAt: now,
    updatedAt: now,
    createdBy: input.userId,
  };
  await projects.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "project.create",
    targetType: "project",
    targetId: doc._id,
    meta: { projectNumber: doc.projectNumber, contractValue: doc.contractValue },
  });

  return doc;
}

export async function addProjectMilestone(input: {
  businessId: string;
  projectId: string;
  name: string;
  amount: number;
  dueDate: Date | null;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  if (input.amount <= 0) throw new Error("Milestone amount must be greater than zero.");
  const { projects } = await collections();
  const project = await projects.findOne({
    _id: input.projectId,
    businessId: input.businessId,
  });
  if (!project) throw new Error("Project not found.");

  const milestone: ProjectMilestone = {
    milestoneId: await newId(),
    name: input.name,
    amount: Math.round(input.amount),
    dueDate: input.dueDate,
    status: "pending",
    approvedAt: null,
    approvedBy: "",
    invoiceId: null,
    note: "",
  };

  await projects.updateOne(
    { _id: project._id, businessId: input.businessId },
    { $push: { milestones: milestone }, $set: { updatedAt: new Date() } },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "project.milestone_add",
    targetType: "project",
    targetId: project._id,
    meta: { name: milestone.name, amount: milestone.amount },
  });
}

export async function approveMilestone(input: {
  businessId: string;
  projectId: string;
  milestoneId: string;
  approvedBy: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { projects } = await collections();
  const project = await projects.findOne({
    _id: input.projectId,
    businessId: input.businessId,
  });
  if (!project) throw new Error("Project not found.");
  const milestone = project.milestones.find(
    (entry) => entry.milestoneId === input.milestoneId,
  );
  if (!milestone) throw new Error("Milestone not found.");
  if (milestone.status !== "pending") throw new Error("This milestone is already approved.");

  const now = new Date();
  await projects.updateOne(
    {
      _id: project._id,
      businessId: input.businessId,
      "milestones.milestoneId": milestone.milestoneId,
    },
    {
      $set: {
        "milestones.$.status": "approved",
        "milestones.$.approvedAt": now,
        "milestones.$.approvedBy": input.approvedBy,
        updatedAt: now,
      },
    },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "project.milestone_approve",
    targetType: "project",
    targetId: project._id,
    meta: { milestoneId: milestone.milestoneId, approvedBy: input.approvedBy },
  });
}

/** Bills an approved milestone and links the invoice back to the project. */
export async function invoiceMilestone(input: {
  businessId: string;
  projectId: string;
  milestoneId: string;
  userId: string;
  userRole: UserRole;
}): Promise<string> {
  const { projects } = await collections();
  const project = await projects.findOne({
    _id: input.projectId,
    businessId: input.businessId,
  });
  if (!project) throw new Error("Project not found.");
  if (!project.customerId) throw new Error("Link a customer before invoicing.");
  const milestone = project.milestones.find(
    (entry) => entry.milestoneId === input.milestoneId,
  );
  if (!milestone) throw new Error("Milestone not found.");
  if (milestone.status !== "approved") {
    throw new Error("Approve the milestone before invoicing it.");
  }
  if (milestone.invoiceId) throw new Error("This milestone was already invoiced.");

  const sale = await createSale({
    businessId: input.businessId,
    userId: input.userId,
    userRole: input.userRole,
    customerId: project.customerId,
    rawLines: [
      {
        productId: "",
        name: `${project.name}: ${milestone.name}`,
        qty: 1,
        unitPrice: milestone.amount,
        taxRate: 0,
        discount: 0,
      },
    ],
    paymentMethod: "credit",
    paidAmount: 0,
    notes: `Project ${project.projectNumber} milestone`,
  });

  await projects.updateOne(
    {
      _id: project._id,
      businessId: input.businessId,
      "milestones.milestoneId": milestone.milestoneId,
    },
    {
      $set: {
        "milestones.$.status": "invoiced",
        "milestones.$.invoiceId": sale._id,
        updatedAt: new Date(),
      },
      $inc: { invoicedAmount: milestone.amount },
    },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "project.milestone_invoice",
    targetType: "project",
    targetId: project._id,
    meta: {
      milestoneId: milestone.milestoneId,
      invoiceId: sale._id,
      invoiceNumber: sale.invoiceNumber,
    },
  });

  return sale._id;
}

/** Records a project cost with a real expense journal. */
export async function recordProjectExpense(input: {
  businessId: string;
  projectId: string;
  description: string;
  amount: number;
  method: ProjectExpense["method"];
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const amount = Math.round(input.amount);
  if (amount <= 0) throw new Error("Enter an amount greater than zero.");

  const { projects } = await collections();
  const project = await projects.findOne({
    _id: input.projectId,
    businessId: input.businessId,
  });
  if (!project) throw new Error("Project not found.");

  const now = new Date();
  const expense: ProjectExpense = {
    expenseId: await newId(),
    at: now,
    description: input.description,
    amount,
    method: input.method,
    recordedBy: input.userId,
  };

  await ensureChartOfAccounts(input.businessId);
  await postJournal({
    businessId: input.businessId,
    date: now,
    memo: `Project ${project.projectNumber}: ${input.description}`,
    sourceType: "expense",
    sourceId: project._id,
    lines: [
      { code: ACCOUNT.expenses, debit: amount },
      { code: tenderAccount(input.method), credit: amount },
    ],
  });

  await projects.updateOne(
    { _id: project._id, businessId: input.businessId },
    { $push: { expenses: expense }, $inc: { expenseTotal: amount }, $set: { updatedAt: now } },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "project.expense",
    targetType: "project",
    targetId: project._id,
    meta: { description: input.description, amount, method: input.method },
  });
}

export async function updateProjectProgress(input: {
  businessId: string;
  projectId: string;
  status: ProjectStatus;
  progress: number;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { projects } = await collections();
  const project = await projects.findOne({
    _id: input.projectId,
    businessId: input.businessId,
  });
  if (!project) throw new Error("Project not found.");

  const progress = Math.max(0, Math.min(100, Math.round(input.progress)));
  await projects.updateOne(
    { _id: project._id, businessId: input.businessId },
    { $set: { status: input.status, progress, updatedAt: new Date() } },
  );
  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "project.progress",
    targetType: "project",
    targetId: project._id,
    meta: { status: input.status, progress },
  });
}
