import "server-only";

import { collections, newId } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import type {
  BankReconciliationDoc,
  FinancialAccountDoc,
  FinancialAccountType,
  UserRole,
} from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";

const CHART_FOR_TYPE: Record<FinancialAccountType, string> = {
  cash: ACCOUNT.cash,
  bank: ACCOUNT.bank,
  wallet: ACCOUNT.wallet,
};

export interface CreateFinancialAccountInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  name: string;
  type: FinancialAccountType;
  branchId: string | null;
  bankName: string;
  accountNumber: string;
  walletProvider: string;
  openingBalance: number;
}

/** Registers a real cash register, bank account or wallet under its chart account. */
export async function createFinancialAccount(
  input: CreateFinancialAccountInput,
): Promise<FinancialAccountDoc> {
  const openingBalance = Math.max(0, Math.round(input.openingBalance));

  return withTransaction(async (session) => {
    const { financialAccounts } = await collections();
    const now = new Date();
    const chartCode = CHART_FOR_TYPE[input.type];

    const doc: FinancialAccountDoc = {
      _id: await newId(),
      businessId: input.businessId,
      name: input.name,
      type: input.type,
      chartCode,
      branchId: input.branchId,
      bankName: input.bankName,
      accountNumber: input.accountNumber,
      walletProvider: input.walletProvider,
      openingBalance,
      balance: openingBalance,
      status: "active",
      createdAt: now,
      updatedAt: now,
    };
    await financialAccounts.insertOne(doc, { session });

    if (openingBalance > 0) {
      await ensureChartOfAccounts(input.businessId, session);
      await postJournal(
        {
          businessId: input.businessId,
          date: now,
          memo: `Opening balance: ${input.name}`,
          sourceType: "opening",
          sourceId: doc._id,
          lines: [
            { code: chartCode, debit: openingBalance },
            { code: ACCOUNT.equity, credit: openingBalance },
          ],
        },
        session,
      );
    }

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "financial_account.create",
      targetType: "financial_account",
      targetId: doc._id,
      meta: { name: input.name, type: input.type, openingBalance },
      session,
    });

    return doc;
  });
}

export interface TransferInput {
  businessId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  note: string;
  userId: string;
  userRole: UserRole;
}

/**
 * Moves money between the business's own accounts. Only a difference between
 * chart accounts posts a journal, so a transfer is never income or expense.
 */
export async function transferBetweenAccounts(input: TransferInput): Promise<void> {
  const amount = Math.round(input.amount);
  if (amount <= 0) throw new Error("Enter an amount greater than zero.");
  if (input.fromAccountId === input.toAccountId) {
    throw new Error("Choose two different accounts.");
  }

  await withTransaction(async (session) => {
    const { financialAccounts } = await collections();
    const from = await financialAccounts.findOne(
      { _id: input.fromAccountId, businessId: input.businessId, status: "active" },
      { session },
    );
    if (!from) throw new Error("Source account not found.");
    const to = await financialAccounts.findOne(
      { _id: input.toAccountId, businessId: input.businessId, status: "active" },
      { session },
    );
    if (!to) throw new Error("Destination account not found.");

    const now = new Date();
    const moved = await financialAccounts.findOneAndUpdate(
      { _id: from._id, businessId: input.businessId, balance: { $gte: amount } },
      { $inc: { balance: -amount }, $set: { updatedAt: now } },
      { session },
    );
    if (!moved) {
      throw new Error(`Not enough balance in ${from.name}.`);
    }
    await financialAccounts.updateOne(
      { _id: to._id, businessId: input.businessId },
      { $inc: { balance: amount }, $set: { updatedAt: now } },
      { session },
    );

    if (from.chartCode !== to.chartCode) {
      await ensureChartOfAccounts(input.businessId, session);
      await postJournal(
        {
          businessId: input.businessId,
          date: now,
          memo: `Transfer ${from.name} → ${to.name}`,
          sourceType: "payment",
          sourceId: from._id,
          lines: [
            { code: to.chartCode, debit: amount },
            { code: from.chartCode, credit: amount },
          ],
        },
        session,
      );
    }

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "financial_account.transfer",
      targetType: "financial_account",
      targetId: from._id,
      meta: {
        from: from.name,
        to: to.name,
        amount,
        note: input.note,
        journal: from.chartCode !== to.chartCode,
      },
      session,
    });
  });
}

export type AccountEntryKind =
  | "owner_investment"
  | "owner_withdrawal"
  | "bank_charge"
  | "loan_received";

export async function postAccountEntry(input: {
  businessId: string;
  accountId: string;
  kind: AccountEntryKind;
  amount: number;
  note: string;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const amount = Math.round(input.amount);
  if (amount <= 0) throw new Error("Enter an amount greater than zero.");

  await withTransaction(async (session) => {
    const { financialAccounts } = await collections();
    const account = await financialAccounts.findOne(
      { _id: input.accountId, businessId: input.businessId, status: "active" },
      { session },
    );
    if (!account) throw new Error("Account not found.");

    const increases = input.kind === "owner_investment" || input.kind === "loan_received";
    const now = new Date();
    if (increases) {
      await financialAccounts.updateOne(
        { _id: account._id, businessId: input.businessId },
        { $inc: { balance: amount }, $set: { updatedAt: now } },
        { session },
      );
    } else {
      const moved = await financialAccounts.findOneAndUpdate(
        { _id: account._id, businessId: input.businessId, balance: { $gte: amount } },
        { $inc: { balance: -amount }, $set: { updatedAt: now } },
        { session },
      );
      if (!moved) throw new Error(`Not enough balance in ${account.name}.`);
    }

    await ensureChartOfAccounts(input.businessId, session);
    const lines =
      input.kind === "owner_investment"
        ? [
            { code: account.chartCode, debit: amount },
            { code: ACCOUNT.equity, credit: amount },
          ]
        : input.kind === "owner_withdrawal"
          ? [
              { code: ACCOUNT.equity, debit: amount },
              { code: account.chartCode, credit: amount },
            ]
          : input.kind === "bank_charge"
            ? [
                { code: ACCOUNT.expenses, debit: amount },
                { code: account.chartCode, credit: amount },
              ]
            : [
                { code: account.chartCode, debit: amount },
                { code: ACCOUNT.loans, credit: amount },
              ];

    await postJournal(
      {
        businessId: input.businessId,
        date: now,
        memo: `${input.kind.replace(/_/g, " ")} · ${account.name}${input.note ? ` (${input.note})` : ""}`,
        sourceType: input.kind === "bank_charge" ? "expense" : "payment",
        sourceId: account._id,
        lines,
      },
      session,
    );

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: `financial_account.${input.kind}`,
      targetType: "financial_account",
      targetId: account._id,
      meta: { amount, note: input.note },
      session,
    });
  });
}

/** Records a statement balance against the book balance and flags the gap. */
export async function recordAccountReconciliation(input: {
  businessId: string;
  accountId: string;
  statementDate: Date;
  statementBalance: number;
  note: string;
  userId: string;
  userRole: UserRole;
}): Promise<BankReconciliationDoc> {
  const { bankReconciliations, financialAccounts } = await collections();
  const account = await financialAccounts.findOne({
    _id: input.accountId,
    businessId: input.businessId,
  });
  if (!account) throw new Error("Account not found.");

  const difference = Math.round(input.statementBalance) - account.balance;
  const now = new Date();
  const doc: BankReconciliationDoc = {
    _id: await newId(),
    businessId: input.businessId,
    accountId: account._id,
    accountName: account.name,
    statementDate: input.statementDate,
    statementBalance: Math.round(input.statementBalance),
    bookBalance: account.balance,
    difference,
    note: input.note,
    reconciledAt: difference === 0 ? now : null,
    reconciledBy: difference === 0 ? input.userId : null,
    createdAt: now,
    createdBy: input.userId,
  };
  await bankReconciliations.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "financial_account.reconcile",
    targetType: "financial_account",
    targetId: account._id,
    meta: { statementBalance: doc.statementBalance, bookBalance: doc.bookBalance, difference },
  });

  return doc;
}
