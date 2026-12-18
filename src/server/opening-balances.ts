import "server-only";

import { collections, newId } from "@/lib/collections";
import { withTransaction } from "@/lib/db";
import { formatPaisa } from "@/lib/money";
import type {
  OpeningBalanceCategory,
  OpeningBalanceDoc,
  OpeningBalanceLine,
  UserRole,
} from "@/lib/types";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { recordAudit } from "@/server/audit";
import { nextSequence } from "@/server/sequences";

export interface OpeningBalanceInputLine {
  category: OpeningBalanceCategory;
  label: string;
  /** Positive paisa amount on the chosen side. */
  amount: number;
  side: "debit" | "credit";
  note: string;
}

export interface PostOpeningBalancesInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  lines: OpeningBalanceInputLine[];
  notes: string;
  balanceToEquity: boolean;
}

const CATEGORY_ACCOUNTS: Record<
  OpeningBalanceCategory,
  { code: string; name: string }
> = {
  cash: { code: ACCOUNT.cash, name: "Cash in hand" },
  bank: { code: ACCOUNT.bank, name: "Bank / QR clearing" },
  wallet: { code: ACCOUNT.wallet, name: "Digital wallets" },
  receivable: { code: ACCOUNT.receivable, name: "Accounts receivable (customers)" },
  payable: { code: ACCOUNT.payable, name: "Accounts payable (suppliers)" },
  staff: { code: ACCOUNT.staffAdvances, name: "Staff advances" },
  inventory: { code: ACCOUNT.inventory, name: "Inventory" },
  fixed_asset: { code: ACCOUNT.fixedAssets, name: "Fixed assets" },
  loan: { code: ACCOUNT.loans, name: "Loans payable" },
  capital: { code: ACCOUNT.equity, name: "Owner's equity" },
};

export function isOpeningBalanceCategory(
  value: string,
): value is OpeningBalanceCategory {
  return value in CATEGORY_ACCOUNTS;
}

function accountFor(
  category: OpeningBalanceCategory,
  side: "debit" | "credit",
): { code: string; name: string } {
  if (category === "staff" && side === "credit") {
    return { code: ACCOUNT.staffPayable, name: "Staff payable" };
  }
  return CATEGORY_ACCOUNTS[category];
}

/**
 * Posts one opening balance sheet: every migrated balance becomes a journal
 * line, with an optional explicit equity plug. The document stores the lines
 * so the opening trial balance can be re-checked later.
 */
export async function postOpeningBalances(
  input: PostOpeningBalancesInput,
): Promise<OpeningBalanceDoc> {
  const positive = input.lines.filter((line) => line.amount > 0);
  if (positive.length === 0) {
    throw new Error("Enter at least one opening balance.");
  }

  return withTransaction(async (session) => {
    const { openingBalances } = await collections();
    const now = new Date();

    const lines: OpeningBalanceLine[] = await Promise.all(
      positive.map(async (line) => {
        const account = accountFor(line.category, line.side);
        return {
          lineId: await newId(),
          category: line.category,
          label: line.label || account.name,
          accountCode: account.code,
          accountName: account.name,
          amount: line.amount,
          side: line.side,
          note: line.note,
        };
      }),
    );

    let totalDebit = lines
      .filter((line) => line.side === "debit")
      .reduce((sum, line) => sum + line.amount, 0);
    let totalCredit = lines
      .filter((line) => line.side === "credit")
      .reduce((sum, line) => sum + line.amount, 0);

    const difference = totalDebit - totalCredit;
    let balancedToEquity = 0;

    if (difference !== 0) {
      if (!input.balanceToEquity) {
        throw new Error(
          `Opening entries are not balanced: debits ${formatPaisa(
            totalDebit,
          )}, credits ${formatPaisa(
            totalCredit,
          )}. Fix the amounts or tick “Post the difference to owner's equity”.`,
        );
      }
      const side = difference > 0 ? "credit" : "debit";
      const amount = Math.abs(difference);
      lines.push({
        lineId: await newId(),
        category: "capital",
        label: "Difference posted to owner's equity",
        accountCode: ACCOUNT.equity,
        accountName: "Owner's equity",
        amount,
        side,
        note: "Balancing entry requested at posting",
      });
      balancedToEquity = amount;
      if (side === "credit") totalCredit += amount;
      else totalDebit += amount;
    }

    await ensureChartOfAccounts(input.businessId, session);

    const year = now.getFullYear();
    const value = await nextSequence(
      input.businessId,
      `opening_balance:${year}`,
      session,
    );
    const reference = `OB-${year}-${String(value).padStart(4, "0")}`;
    const docId = await newId();

    await postJournal(
      {
        businessId: input.businessId,
        date: now,
        memo: `Opening balances ${reference}`,
        sourceType: "opening",
        sourceId: docId,
        lines: lines.map((line) => ({
          code: line.accountCode,
          debit: line.side === "debit" ? line.amount : 0,
          credit: line.side === "credit" ? line.amount : 0,
        })),
      },
      session,
    );

    const doc: OpeningBalanceDoc = {
      _id: docId,
      businessId: input.businessId,
      reference,
      date: now,
      lines,
      totalDebit,
      totalCredit,
      balancedToEquity,
      notes: input.notes,
      createdAt: now,
      createdBy: input.userId,
    };

    await openingBalances.insertOne(doc, { session });

    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "opening_balance.post",
      targetType: "opening_balance",
      targetId: docId,
      meta: {
        reference,
        totalDebit,
        totalCredit,
        balancedToEquity,
        lines: lines.length,
      },
      session,
    });

    return doc;
  });
}
