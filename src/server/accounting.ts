import "server-only";

import type { ClientSession } from "mongodb";
import { collections, newId } from "@/lib/collections";
import type { AccountType, JournalDoc, JournalLine } from "@/lib/types";
import { assertPeriodOpen } from "@/server/periods";

interface ChartEntry {
  code: string;
  name: string;
  type: AccountType;
}

/** Standard chart of accounts seeded for every tenant. */
export const CHART_OF_ACCOUNTS: ChartEntry[] = [
  { code: "1000", name: "Cash in hand", type: "asset" },
  { code: "1010", name: "Bank / QR clearing", type: "asset" },
  { code: "1020", name: "Digital wallets", type: "asset" },
  { code: "1100", name: "Accounts receivable (customers)", type: "asset" },
  { code: "1200", name: "Inventory", type: "asset" },
  { code: "1300", name: "Input VAT (purchase)", type: "asset" },
  { code: "1400", name: "Fixed assets", type: "asset" },
  { code: "1410", name: "Accumulated depreciation", type: "asset" },
  { code: "1500", name: "Staff advances", type: "asset" },
  { code: "2000", name: "Accounts payable (suppliers)", type: "liability" },
  { code: "2100", name: "Output VAT (sales)", type: "liability" },
  { code: "2200", name: "Customer advances", type: "liability" },
  { code: "2300", name: "Staff payable", type: "liability" },
  { code: "2400", name: "Loans payable", type: "liability" },
  { code: "2500", name: "Security deposits held", type: "liability" },
  { code: "2600", name: "TDS payable", type: "liability" },
  { code: "2700", name: "SSF payable", type: "liability" },
  { code: "3000", name: "Owner's equity", type: "equity" },
  { code: "4000", name: "Sales revenue", type: "income" },
  { code: "4100", name: "Service revenue", type: "income" },
  { code: "5000", name: "Cost of goods sold", type: "expense" },
  { code: "6000", name: "Operating expenses", type: "expense" },
  { code: "6100", name: "Depreciation expense", type: "expense" },
  { code: "6200", name: "Interest expense", type: "expense" },
  { code: "6400", name: "Payroll expense", type: "expense" },
];

export const ACCOUNT = {
  cash: "1000",
  bank: "1010",
  wallet: "1020",
  receivable: "1100",
  inventory: "1200",
  inputVat: "1300",
  fixedAssets: "1400",
  accumulatedDepreciation: "1410",
  staffAdvances: "1500",
  payable: "2000",
  outputVat: "2100",
  advances: "2200",
  staffPayable: "2300",
  loans: "2400",
  securityDeposits: "2500",
  tdsPayable: "2600",
  ssfPayable: "2700",
  equity: "3000",
  sales: "4000",
  service: "4100",
  cogs: "5000",
  expenses: "6000",
  depreciationExpense: "6100",
  interestExpense: "6200",
  payrollExpense: "6400",
} as const;

const ACCOUNT_BY_CODE = new Map(CHART_OF_ACCOUNTS.map((entry) => [entry.code, entry]));

export async function ensureChartOfAccounts(
  businessId: string,
  session?: ClientSession,
): Promise<void> {
  const { accounts } = await collections();
  const now = new Date();
  await accounts.bulkWrite(
    CHART_OF_ACCOUNTS.map((entry) => ({
      updateOne: {
        filter: { businessId, code: entry.code },
        update: {
          $setOnInsert: {
            _id: `${businessId}:${entry.code}`,
            businessId,
            code: entry.code,
            name: entry.name,
            type: entry.type,
            createdAt: now,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false, session },
  );
}

export interface PostJournalInput {
  businessId: string;
  date: Date;
  memo: string;
  sourceType: JournalDoc["sourceType"];
  sourceId: string;
  lines: { code: string; debit?: number; credit?: number }[];
}

/**
 * Writes one balanced, immutable journal. Throws if debits and credits differ,
 * so an unbalanced document can never be posted.
 */
export async function postJournal(
  input: PostJournalInput,
  session?: ClientSession,
): Promise<JournalDoc | null> {
  const lines: JournalLine[] = input.lines
    .map((line) => {
      const account = ACCOUNT_BY_CODE.get(line.code);
      if (!account) throw new Error(`Unknown account code ${line.code}.`);
      return {
        accountCode: account.code,
        accountName: account.name,
        debit: Math.round(line.debit ?? 0),
        credit: Math.round(line.credit ?? 0),
      };
    })
    .filter((line) => line.debit !== 0 || line.credit !== 0);

  if (lines.length === 0) return null;

  const debit = lines.reduce((sum, line) => sum + line.debit, 0);
  const credit = lines.reduce((sum, line) => sum + line.credit, 0);
  if (debit !== credit) {
    throw new Error("The accounting entry is not balanced. Nothing was saved.");
  }

  await assertPeriodOpen(input.businessId, input.date, session);

  const { journals } = await collections();
  const doc: JournalDoc = {
    _id: await newId(),
    businessId: input.businessId,
    date: input.date,
    memo: input.memo,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    lines,
    createdAt: new Date(),
  };
  await journals.insertOne(doc, { session });
  return doc;
}
