import { Suspense } from "react";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, StatCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDateTime } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import type { OpeningBalanceCategory } from "@/lib/types";
import { canOverride, requireBusinessAccess } from "@/server/auth";
import { postOpeningBalancesAction } from "@/server/actions/opening-balances";

export default function OpeningBalancesPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OpeningBalances params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const rows: {
  category: OpeningBalanceCategory;
  label: string;
  hint: string;
  side: "debit" | "credit";
}[] = [
  { category: "cash", label: "Cash in hand", hint: "Counter cash and safe", side: "debit" },
  { category: "bank", label: "Bank balance", hint: "Current / savings accounts", side: "debit" },
  { category: "wallet", label: "Digital wallets", hint: "eSewa, Khalti, Fonepay…", side: "debit" },
  { category: "receivable", label: "Customer receivables", hint: "Customers who owe you", side: "debit" },
  { category: "payable", label: "Supplier payables", hint: "Suppliers you owe", side: "credit" },
  { category: "staff", label: "Staff balance", hint: "Advance = debit · salary due = credit", side: "debit" },
  { category: "inventory", label: "Inventory", hint: "Leave 0 if you used Opening stock", side: "debit" },
  { category: "fixed_asset", label: "Fixed assets", hint: "Equipment, vehicles, furniture", side: "debit" },
  { category: "loan", label: "Outstanding loans", hint: "Bank or lender loans", side: "credit" },
  { category: "capital", label: "Owner capital", hint: "What the owner has invested", side: "credit" },
];

async function OpeningBalances({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);
  const canPost = canOverride(membership);

  const { openingBalances } = await collections();
  const docs = await openingBalances
    .find({ businessId })
    .sort({ createdAt: -1 })
    .limit(20)
    .toArray();

  const totalDebit = docs.reduce((sum, doc) => sum + doc.totalDebit, 0);
  const totalCredit = docs.reduce((sum, doc) => sum + doc.totalCredit, 0);
  const plugged = docs.reduce((sum, doc) => sum + doc.balancedToEquity, 0);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Existing business · Migration
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Opening financial balances{" "}
          <span className="font-np text-[18px] font-bold text-ink-500">सुरु मौज्दात हिसाब</span>
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Bring your existing position into Saathi: cash, bank, wallets, khata,
          staff, assets, loans and capital. Each posting produces accounting
          entries and an opening trial balance you can check.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Opening sheets" value={docs.length} hint="Posted documents" icon="database" />
        <StatCard label="Total debits" value={formatPaisa(totalDebit)} hint="Assets and capital applied" icon="wallet" tone="gold" />
        <StatCard label="Total credits" value={formatPaisa(totalCredit)} hint="Must equal debits" icon="wallet" tone="sky" />
        <StatCard label="Equity plugs" value={formatPaisa(plugged)} hint="Differences posted to capital" icon="alert" tone="violet" />
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[10.5px] leading-relaxed text-amber-800">
        <Icon name="shield" size={13} className="mt-0.5 shrink-0" />
        <span>
          Enter each balance once. If you already recorded goods in Opening
          stock, leave Inventory here at zero to avoid counting it twice.
          A sheet posts only when debits equal credits, unless you explicitly
          ask for the difference to go to owner&apos;s equity.
        </span>
      </div>

      {canPost ? (
        <SectionCard
          title="Post an opening balance sheet"
          description="Amounts in NPR. Choose debit or credit for each balance."
        >
          <ActionForm
            action={postOpeningBalancesAction}
            submitLabel="Post opening balances"
            pendingLabel="Posting…"
            resetOnSuccess={false}
          >
            <input type="hidden" name="businessId" value={businessId} />

            <div className="space-y-2">
              {rows.map((row) => (
                <div
                  key={row.category}
                  className="grid items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 sm:grid-cols-[1fr_130px_96px]"
                >
                  <input type="hidden" name="lineCategory" value={row.category} />
                  <input type="hidden" name="lineLabel" value={row.label} />
                  <div>
                    <p className="text-[10.5px] font-bold text-ink-800">{row.label}</p>
                    <p className="text-[9px] leading-relaxed text-ink-400">{row.hint}</p>
                  </div>
                  <input
                    name="lineAmount"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    aria-label={`${row.label} amount`}
                    className={inputClass}
                  />
                  <select
                    name="lineSide"
                    defaultValue={row.side}
                    aria-label={`${row.label} side`}
                    className={inputClass}
                  >
                    <option value="debit">Debit</option>
                    <option value="credit">Credit</option>
                  </select>
                </div>
              ))}
            </div>

            <label className="flex items-start gap-2 rounded-xl bg-sand-50 px-3 py-2.5 text-[10px] font-semibold text-ink-600">
              <input type="checkbox" name="balanceToEquity" className="mt-0.5 h-3.5 w-3.5 accent-brand-600" />
              Post the difference to owner&apos;s equity if debits and credits do
              not match (recorded as an explicit balancing line).
            </label>

            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
              <input name="notes" maxLength={500} placeholder="Counted on…, approved by…" className={inputClass} />
            </label>
          </ActionForm>
        </SectionCard>
      ) : (
        <SectionCard title="Posting is restricted" description="Only members with confidential financial access can post opening balances.">
          <p className="text-[10.5px] leading-relaxed text-ink-400">
            You can review posted sheets below. Ask the owner to grant the
            “Confidential financials” permission if you should post them.
          </p>
        </SectionCard>
      )}

      <SectionCard
        title="Posted opening sheets"
        description="Each sheet keeps its lines so the trial balance can be re-checked."
        action={<Badge tone="neutral">{docs.length} posted</Badge>}
      >
        {docs.length === 0 ? (
          <EmptyState
            icon="database"
            title="Nothing migrated yet"
            body="The first opening sheet will appear here with its trial balance."
          />
        ) : (
          <ul className="divide-y divide-line/70">
            {docs.map((doc) => {
              const accounts = new Map<
                string,
                { name: string; debit: number; credit: number }
              >();
              for (const line of doc.lines) {
                const row = accounts.get(line.accountCode) ?? {
                  name: line.accountName,
                  debit: 0,
                  credit: 0,
                };
                if (line.side === "debit") row.debit += line.amount;
                else row.credit += line.amount;
                accounts.set(line.accountCode, row);
              }
              const balanced = doc.totalDebit === doc.totalCredit;

              return (
                <li key={doc._id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-bold text-ink-900">
                        {doc.reference}
                        <Badge tone={balanced ? "brand" : "red"}>
                          {balanced ? "Balanced" : "Not balanced"}
                        </Badge>
                        {doc.balancedToEquity > 0 && (
                          <Badge tone="amber">
                            {formatPaisa(doc.balancedToEquity)} to equity
                          </Badge>
                        )}
                      </p>
                      <p className="text-[9.5px] font-semibold text-ink-400">
                        {doc.lines.length} lines · {formatDateTime(doc.createdAt)}
                        {doc.notes ? ` · ${doc.notes}` : ""}
                      </p>
                    </div>
                    <p className="text-right text-[10.5px] font-extrabold text-ink-800 tabular">
                      Dr {formatPaisa(doc.totalDebit)} · Cr {formatPaisa(doc.totalCredit)}
                    </p>
                  </div>

                  <details className="mt-2 rounded-xl border border-line bg-sand-50/60 px-3 py-2">
                    <summary className="cursor-pointer text-[9.5px] font-extrabold text-brand-700">
                      Opening trial balance
                    </summary>
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full min-w-[420px] text-left text-[10px]">
                        <thead>
                          <tr className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
                            <th className="pb-1.5">Account</th>
                            <th className="pb-1.5 text-right">Debit</th>
                            <th className="pb-1.5 text-right">Credit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line/60">
                          {[...accounts.entries()].map(([code, row]) => (
                            <tr key={code}>
                              <td className="py-1.5 font-semibold text-ink-700">
                                {row.name}{" "}
                                <span className="font-mono text-[8px] text-ink-400">{code}</span>
                              </td>
                              <td className="py-1.5 text-right font-bold text-ink-800 tabular">
                                {row.debit ? formatPaisa(row.debit) : "—"}
                              </td>
                              <td className="py-1.5 text-right font-bold text-ink-800 tabular">
                                {row.credit ? formatPaisa(row.credit) : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-line text-[10px] font-extrabold text-ink-900">
                            <td className="pt-1.5">Total</td>
                            <td className="pt-1.5 text-right tabular">{formatPaisa(doc.totalDebit)}</td>
                            <td className="pt-1.5 text-right tabular">{formatPaisa(doc.totalCredit)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
