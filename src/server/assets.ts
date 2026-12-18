import "server-only";

import { collections, newId } from "@/lib/collections";
import { addMonths } from "@/lib/dates";
import { withTransaction } from "@/lib/db";
import type {
  FixedAssetDoc,
  LoanDoc,
  LoanInstallment,
  UserRole,
} from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { postPaymentInSession } from "@/server/payment-ledger";

export interface CreateAssetInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  name: string;
  category: string;
  purchaseDate: Date;
  cost: number;
  salvageValue: number;
  usefulLifeMonths: number;
  branchId: string | null;
  notes: string;
}

export async function createFixedAsset(
  input: CreateAssetInput,
): Promise<FixedAssetDoc> {
  if (input.cost <= 0) throw new Error("Enter the asset cost.");
  if (input.usefulLifeMonths <= 0) throw new Error("Enter a useful life in months.");
  if (input.salvageValue < 0 || input.salvageValue >= input.cost) {
    throw new Error("Salvage value must be lower than the cost.");
  }

  const { fixedAssets } = await collections();
  const now = new Date();
  const doc: FixedAssetDoc = {
    _id: await newId(),
    businessId: input.businessId,
    name: input.name,
    category: input.category,
    purchaseDate: input.purchaseDate,
    cost: Math.round(input.cost),
    salvageValue: Math.round(input.salvageValue),
    usefulLifeMonths: input.usefulLifeMonths,
    branchId: input.branchId,
    accumulatedDepreciation: 0,
    bookValue: Math.round(input.cost),
    monthsDepreciated: 0,
    lastDepreciatedAt: null,
    status: "active",
    maintenance: [],
    notes: input.notes,
    createdAt: now,
    updatedAt: now,
  };
  await fixedAssets.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "asset.create",
    targetType: "fixed_asset",
    targetId: doc._id,
    meta: { name: doc.name, cost: doc.cost, usefulLifeMonths: doc.usefulLifeMonths },
  });

  return doc;
}

/**
 * Posts straight-line depreciation for a number of months, capped at the
 * asset's remaining life so it can never depreciate below salvage value.
 */
export async function postDepreciation(input: {
  businessId: string;
  assetId: string;
  months: number;
  userId: string;
  userRole: UserRole;
}): Promise<number> {
  return withTransaction(async (session) => {
    const { fixedAssets } = await collections();
    const asset = await fixedAssets.findOne(
      { _id: input.assetId, businessId: input.businessId, status: "active" },
      { session },
    );
    if (!asset) throw new Error("Asset not found.");
    const remainingMonths = asset.usefulLifeMonths - asset.monthsDepreciated;
    if (remainingMonths <= 0) throw new Error("This asset is fully depreciated.");

    const months = Math.min(Math.max(1, Math.round(input.months)), remainingMonths);
    const monthly = Math.round(
      (asset.cost - asset.salvageValue) / asset.usefulLifeMonths,
    );
    const remainingValue =
      asset.cost - asset.salvageValue - asset.accumulatedDepreciation;
    const amount = Math.min(monthly * months, remainingValue);
    if (amount <= 0) throw new Error("Nothing left to depreciate.");

    await ensureChartOfAccounts(input.businessId, session);
    await postJournal(
      {
        businessId: input.businessId,
        date: new Date(),
        memo: `Depreciation: ${asset.name} (${months} month${months === 1 ? "" : "s"})`,
        sourceType: "expense",
        sourceId: asset._id,
        lines: [
          { code: ACCOUNT.depreciationExpense, debit: amount },
          { code: ACCOUNT.accumulatedDepreciation, credit: amount },
        ],
      },
      session,
    );

    await fixedAssets.updateOne(
      { _id: asset._id, businessId: input.businessId },
      {
        $inc: { accumulatedDepreciation: amount, monthsDepreciated: months },
        $set: {
          bookValue: asset.bookValue - amount,
          lastDepreciatedAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { session },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "asset.depreciation",
      targetType: "fixed_asset",
      targetId: asset._id,
      meta: { months, amount },
      session,
    });

    return amount;
  });
}

export async function addAssetMaintenance(input: {
  businessId: string;
  assetId: string;
  description: string;
  cost: number;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { fixedAssets } = await collections();
  const result = await fixedAssets.updateOne(
    { _id: input.assetId, businessId: input.businessId },
    {
      $push: {
        maintenance: {
          at: new Date(),
          description: input.description,
          cost: Math.round(input.cost),
          recordedBy: input.userId,
        },
      },
      $set: { updatedAt: new Date() },
    },
  );
  if (result.matchedCount === 0) throw new Error("Asset not found.");

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "asset.maintenance",
    targetType: "fixed_asset",
    targetId: input.assetId,
    meta: { description: input.description, cost: input.cost },
  });
}

export interface CreateLoanInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  lender: string;
  reference: string;
  principal: number;
  interestRate: number;
  startDate: Date;
  tenureMonths: number;
  notes: string;
  /** Optional account that received the loan; posts the liability when set. */
  accountId: string | null;
}

/** Builds an equal-principal repayment schedule and optionally books the receipt. */
export async function createLoan(input: CreateLoanInput): Promise<LoanDoc> {
  const principal = Math.round(input.principal);
  if (principal <= 0) throw new Error("Enter the loan amount.");
  if (input.tenureMonths <= 0) throw new Error("Enter the tenure in months.");
  if (input.interestRate < 0) throw new Error("Interest rate cannot be negative.");

  return withTransaction(async (session) => {
    const { financialAccounts, loans } = await collections();
    const monthlyRate = input.interestRate / 100 / 12;
    const basePrincipal = Math.floor(principal / input.tenureMonths);

    let outstanding = principal;
    const installments: LoanInstallment[] = [];
    for (let index = 0; index < input.tenureMonths; index += 1) {
      const principalPart =
        index === input.tenureMonths - 1
          ? outstanding
          : Math.min(basePrincipal, outstanding);
      const interestPart = Math.round(outstanding * monthlyRate);
      installments.push({
        installmentId: await newId(),
        dueDate: addMonths(input.startDate, index),
        principal: principalPart,
        interest: interestPart,
        total: principalPart + interestPart,
        status: "pending",
        paidAt: null,
        paymentId: null,
      });
      outstanding -= principalPart;
    }

    const now = new Date();
    const doc: LoanDoc = {
      _id: await newId(),
      businessId: input.businessId,
      lender: input.lender,
      reference: input.reference,
      principal,
      interestRate: input.interestRate,
      startDate: input.startDate,
      tenureMonths: input.tenureMonths,
      emiAmount: installments[0]?.total ?? 0,
      outstandingPrincipal: principal,
      status: "active",
      installments,
      notes: input.notes,
      createdAt: now,
      updatedAt: now,
    };
    await loans.insertOne(doc, { session });

    if (input.accountId) {
      const account = await financialAccounts.findOne(
        { _id: input.accountId, businessId: input.businessId, status: "active" },
        { session },
      );
      if (!account) throw new Error("Receiving account not found.");
      await financialAccounts.updateOne(
        { _id: account._id, businessId: input.businessId },
        { $inc: { balance: principal }, $set: { updatedAt: now } },
        { session },
      );
      await ensureChartOfAccounts(input.businessId, session);
      await postJournal(
        {
          businessId: input.businessId,
          date: now,
          memo: `Loan received from ${input.lender}`,
          sourceType: "payment",
          sourceId: doc._id,
          lines: [
            { code: account.chartCode, debit: principal },
            { code: ACCOUNT.loans, credit: principal },
          ],
        },
        session,
      );
    }

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "loan.create",
      targetType: "loan",
      targetId: doc._id,
      meta: { lender: input.lender, principal, tenureMonths: input.tenureMonths },
      session,
    });

    return doc;
  });
}

/**
 * Pays one installment: principal reduces the loan liability, interest is an
 * expense, and the paying register is reduced. All in one transaction.
 */
export async function payLoanInstallment(input: {
  businessId: string;
  loanId: string;
  installmentId: string;
  accountId: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  await withTransaction(async (session) => {
    const { financialAccounts, loans } = await collections();
    const loan = await loans.findOne(
      { _id: input.loanId, businessId: input.businessId, status: "active" },
      { session },
    );
    if (!loan) throw new Error("Active loan not found.");
    const installment = loan.installments.find(
      (entry) => entry.installmentId === input.installmentId,
    );
    if (!installment) throw new Error("Installment not found.");
    if (installment.status === "paid") throw new Error("This installment is already paid.");

    const account = await financialAccounts.findOne(
      { _id: input.accountId, businessId: input.businessId, status: "active" },
      { session },
    );
    if (!account) throw new Error("Paying account not found.");

    const method =
      account.type === "cash" ? "cash" : account.type === "wallet" ? "wallet" : "bank";

    const result = await postPaymentInSession(
      {
        businessId: input.businessId,
        userId: input.userId,
        userRole: input.userRole,
        partyId: null,
        direction: "out",
        method,
        amount: installment.total,
        debitLines: [
          { code: ACCOUNT.loans, amount: installment.principal },
          ...(installment.interest > 0
            ? [{ code: ACCOUNT.interestExpense, amount: installment.interest }]
            : []),
        ],
        kind: "payment",
        referenceType: "manual",
        referenceId: loan._id,
        note: `Loan installment ${installment.dueDate.toISOString().slice(0, 10)} · ${loan.lender}`,
      },
      session,
    );

    const moved = await financialAccounts.findOneAndUpdate(
      {
        _id: account._id,
        businessId: input.businessId,
        balance: { $gte: installment.total },
      },
      { $inc: { balance: -installment.total }, $set: { updatedAt: new Date() } },
      { session },
    );
    if (!moved) throw new Error(`Not enough balance in ${account.name}.`);

    const nextOutstanding = Math.max(0, loan.outstandingPrincipal - installment.principal);
    await loans.updateOne(
      { _id: loan._id, businessId: input.businessId },
      {
        $set: {
          "installments.$[inst].status": "paid",
          "installments.$[inst].paidAt": new Date(),
          "installments.$[inst].paymentId": result.payment._id,
          outstandingPrincipal: nextOutstanding,
          ...(nextOutstanding === 0 ? { status: "closed" as const } : {}),
          updatedAt: new Date(),
        },
      },
      { arrayFilters: [{ "inst.installmentId": input.installmentId }], session },
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "loan.installment_paid",
      targetType: "loan",
      targetId: loan._id,
      meta: {
        installmentId: input.installmentId,
        principal: installment.principal,
        interest: installment.interest,
      },
      session,
    });
  });
}
