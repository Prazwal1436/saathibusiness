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
import { canOverride, requireBusinessAccess } from "@/server/auth";
import {
  createFinancialAccountAction,
  postAccountEntryAction,
  reconcileAccountAction,
  transferAccountAction,
} from "@/server/actions/financial-accounts";

export default function AccountsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Accounts params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const typeTone: Record<string, BadgeTone> = {
  cash: "brand",
  bank: "sky",
  wallet: "violet",
};

async function Accounts({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);
  const canManage = canOverride(membership);

  const { bankReconciliations, branches, financialAccounts } = await collections();
  const [accountDocs, branchDocs, reconciliationDocs] = await Promise.all([
    financialAccounts.find({ businessId, status: "active" }).sort({ type: 1, name: 1 }).toArray(),
    branches.find({ businessId }).sort({ isMain: -1, name: 1 }).toArray(),
    bankReconciliations.find({ businessId }).sort({ createdAt: -1 }).limit(10).toArray(),
  ]);

  const totalFor = (type: "cash" | "bank" | "wallet") =>
    accountDocs
      .filter((account) => account.type === type)
      .reduce((sum, account) => sum + account.balance, 0);
  const openDifferences = reconciliationDocs.filter((doc) => doc.difference !== 0).length;

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Accounts
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Cash, bank &amp; wallets
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Registers and accounts roll up to the chart of accounts. Transfers between them are never income or expense.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Cash registers" value={formatPaisa(totalFor("cash"))} hint="Ledger account 1000" icon="banknote" />
        <StatCard label="Bank accounts" value={formatPaisa(totalFor("bank"))} hint="Ledger account 1010" icon="building" tone="sky" />
        <StatCard label="Digital wallets" value={formatPaisa(totalFor("wallet"))} hint="Ledger account 1020" icon="card" tone="gold" />
        <StatCard label="Open differences" value={openDifferences} hint="Latest reconciliations" icon="alert" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4">
          <SectionCard
            title="Your accounts"
            description="Each account has its own balance under a shared chart account."
            action={<Badge tone="neutral">{accountDocs.length} active</Badge>}
          >
            {accountDocs.length === 0 ? (
              <EmptyState
                icon="wallet"
                title="No accounts yet"
                body="Add your cash drawer, bank accounts and wallets to reconcile them."
              />
            ) : (
              <ul className="divide-y divide-line/70">
                {accountDocs.map((account) => (
                  <li key={account._id} className="flex flex-wrap items-center gap-2 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink-900">
                        {account.name}
                        <Badge tone={typeTone[account.type] ?? "neutral"}>{account.type}</Badge>
                      </p>
                      <p className="truncate text-[8.5px] font-semibold text-ink-400">
                        {account.chartCode}
                        {account.bankName ? ` · ${account.bankName}` : ""}
                        {account.walletProvider ? ` · ${account.walletProvider}` : ""}
                        {account.accountNumber ? ` · ${account.accountNumber}` : ""}
                        {account.branchId
                          ? ` · ${branchDocs.find((branch) => branch._id === account.branchId)?.name ?? "Branch"}`
                          : ""}
                      </p>
                    </div>
                    <span className="text-[11px] font-extrabold text-ink-800 tabular">
                      {formatPaisa(account.balance)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Recent reconciliations" description="Statement balance compared with the books.">
            {reconciliationDocs.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">Nothing reconciled yet.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {reconciliationDocs.map((doc) => (
                  <li key={doc._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">
                        {doc.accountName} · {formatDate(doc.statementDate)}
                      </p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        Statement {formatPaisa(doc.statementBalance)} · books {formatPaisa(doc.bookBalance)}
                        {doc.note ? ` · ${doc.note}` : ""}
                      </p>
                    </div>
                    <Badge tone={doc.difference === 0 ? "brand" : "amber"}>
                      {doc.difference === 0 ? "Matched" : `Diff ${formatPaisa(doc.difference)}`}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4">
          {canManage ? (
            <>
              <SectionCard title="Add an account" description="A register, bank account or wallet.">
                <ActionForm action={createFinancialAccountAction} submitLabel="Add account" pendingLabel="Saving…">
                  <input type="hidden" name="businessId" value={businessId} />
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="col-span-2 block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Name</span>
                      <input name="name" required placeholder="Counter cash / NIC bank / eSewa" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Type</span>
                      <select name="type" defaultValue="cash" className={inputClass}>
                        <option value="cash">Cash register</option>
                        <option value="bank">Bank account</option>
                        <option value="wallet">Digital wallet</option>
                      </select>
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
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Bank / provider</span>
                      <input name="bankName" placeholder="NIC Asia / eSewa" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Account no.</span>
                      <input name="accountNumber" className={inputClass} />
                    </label>
                    <label className="col-span-2 block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Opening balance</span>
                      <input name="openingBalance" type="number" min="0" step="0.01" placeholder="0.00" className={inputClass} />
                    </label>
                  </div>
                </ActionForm>
              </SectionCard>

              <SectionCard title="Transfer money" description="Between your own accounts. No income or expense is posted.">
                {accountDocs.length < 2 ? (
                  <p className="text-[10.5px] text-ink-400">Add at least two accounts first.</p>
                ) : (
                  <ActionForm action={transferAccountAction} submitLabel="Record transfer" pendingLabel="Moving…">
                    <input type="hidden" name="businessId" value={businessId} />
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold text-ink-600">From</span>
                        <select name="fromAccountId" required className={inputClass}>
                          {accountDocs.map((account) => (
                            <option key={account._id} value={account._id}>{account.name} · {formatPaisa(account.balance)}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold text-ink-600">To</span>
                        <select name="toAccountId" required className={inputClass}>
                          {accountDocs.map((account) => (
                            <option key={account._id} value={account._id}>{account.name}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold text-ink-600">Amount</span>
                        <input name="amount" type="number" min="0.01" step="0.01" required className={inputClass} />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold text-ink-600">Note</span>
                        <input name="note" maxLength={200} className={inputClass} />
                      </label>
                    </div>
                  </ActionForm>
                )}
              </SectionCard>

              <SectionCard title="Post an account entry" description="Owner money, bank charges or a loan received.">
                <ActionForm action={postAccountEntryAction} submitLabel="Post entry" pendingLabel="Posting…">
                  <input type="hidden" name="businessId" value={businessId} />
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Type</span>
                      <select name="kind" defaultValue="owner_investment" className={inputClass}>
                        <option value="owner_investment">Owner investment</option>
                        <option value="owner_withdrawal">Owner withdrawal</option>
                        <option value="bank_charge">Bank charge</option>
                        <option value="loan_received">Loan received</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Account</span>
                      <select name="accountId" required className={inputClass}>
                        {accountDocs.map((account) => (
                          <option key={account._id} value={account._id}>{account.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Amount</span>
                      <input name="amount" type="number" min="0.01" step="0.01" required className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Note</span>
                      <input name="note" maxLength={200} className={inputClass} />
                    </label>
                  </div>
                </ActionForm>
              </SectionCard>

              <SectionCard title="Reconcile an account" description="Enter the statement balance; the gap stays visible.">
                <ActionForm action={reconcileAccountAction} submitLabel="Save reconciliation" pendingLabel="Saving…">
                  <input type="hidden" name="businessId" value={businessId} />
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="col-span-2 block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Account</span>
                      <select name="accountId" required className={inputClass}>
                        {accountDocs.map((account) => (
                          <option key={account._id} value={account._id}>{account.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Statement date</span>
                      <input name="statementDate" type="date" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Statement balance</span>
                      <input name="statementBalance" type="number" step="0.01" required className={inputClass} />
                    </label>
                    <label className="col-span-2 block">
                      <span className="mb-1 block text-[10px] font-bold text-ink-600">Note</span>
                      <input name="note" maxLength={300} placeholder="Uncleared cheque, bank charge…" className={inputClass} />
                    </label>
                  </div>
                </ActionForm>
              </SectionCard>
            </>
          ) : (
            <SectionCard title="Restricted" description="Only confidential financial access can move money.">
              <p className="text-[10.5px] leading-relaxed text-ink-400">
                You can view the accounts and reconciliations. Ask the owner for the
                “Confidential financials” permission to manage them.
              </p>
            </SectionCard>
          )}
        </div>
      </div>
    </div>
  );
}
