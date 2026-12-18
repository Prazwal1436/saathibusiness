import { Suspense } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import {
  Badge,
  EmptyState,
  SectionCard,
  StatCard,
} from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import {
  canManageFinance,
  canOverride,
  requireBusinessAccess,
} from "@/server/auth";
import {
  addMaintenanceAction,
  createAssetAction,
  createLoanAction,
  payLoanAction,
  postDepreciationAction,
} from "@/server/actions/assets";

export default function AssetsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Assets params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Assets({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);
  const canManage = canManageFinance(membership);
  const canPost = canOverride(membership);

  const { branches, financialAccounts, fixedAssets, loans } = await collections();
  const [assetDocs, loanDocs, accountDocs, branchDocs] = await Promise.all([
    fixedAssets.find({ businessId }).sort({ createdAt: -1 }).limit(100).toArray(),
    loans.find({ businessId }).sort({ createdAt: -1 }).limit(50).toArray(),
    financialAccounts.find({ businessId, status: "active" }).sort({ name: 1 }).toArray(),
    branches.find({ businessId }).sort({ isMain: -1, name: 1 }).toArray(),
  ]);

  const assetCost = assetDocs.reduce((sum, asset) => sum + asset.cost, 0);
  const bookValue = assetDocs.reduce((sum, asset) => sum + asset.bookValue, 0);
  const depreciated = assetDocs.reduce((sum, asset) => sum + asset.accumulatedDepreciation, 0);
  const loanOutstanding = loanDocs.reduce((sum, loan) => sum + loan.outstandingPrincipal, 0);

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Assets &amp; liabilities
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Machinery, property &amp; loans
        </h1>
        <p className="mt-1 text-[12px] text-muted">
          Depreciation and loan interest post real journals. Principal repayment is never an expense.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Asset cost" value={formatPaisa(assetCost)} hint={`${assetDocs.length} assets`} icon="building" />
        <StatCard label="Book value" value={formatPaisa(bookValue)} hint="Cost − depreciation" icon="layers" tone="sky" />
        <StatCard label="Depreciated" value={formatPaisa(depreciated)} hint="Accumulated" icon="trend" tone="gold" />
        <StatCard label="Loan outstanding" value={formatPaisa(loanOutstanding)} hint="Principal only" icon="wallet" tone="violet" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-4">
          <SectionCard title="Asset register" description="Each asset depreciates straight-line and never below salvage value.">
            {assetDocs.length === 0 ? (
              <EmptyState icon="building" title="No assets" body="Add machinery, furniture, computers or vehicles with the form beside this card." />
            ) : (
              <ul className="divide-y divide-line/70">
                {assetDocs.map((asset) => (
                  <li key={asset._id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-ink-900">
                          {asset.name}
                          <Badge tone="neutral">{asset.category}</Badge>
                          {asset.status === "disposed" && <Badge tone="red">Disposed</Badge>}
                        </p>
                        <p className="text-[9px] font-semibold text-ink-400">
                          bought {formatDate(asset.purchaseDate)} · {asset.monthsDepreciated}/{asset.usefulLifeMonths} months
                          {asset.branchId ? ` · ${branchDocs.find((branch) => branch._id === asset.branchId)?.name ?? "Branch"}` : ""}
                          {asset.maintenance.length > 0 ? ` · ${asset.maintenance.length} maintenance` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] font-extrabold text-ink-800">{formatPaisa(asset.bookValue)}</p>
                        <p className="text-[8.5px] font-semibold text-ink-400">of {formatPaisa(asset.cost)}</p>
                      </div>
                    </div>

                    {canManage && asset.status === "active" && (
                      <details className="rounded-xl border border-line bg-sand-50/60 px-2.5 py-2">
                        <summary className="cursor-pointer text-[9.5px] font-extrabold text-brand-700">
                          Depreciate or maintain
                        </summary>
                        <div className="mt-2 space-y-2.5">
                          {canPost && (
                            <ActionForm action={postDepreciationAction} submitLabel="Post depreciation" className="flex items-end gap-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                              <input type="hidden" name="businessId" value={businessId} />
                              <input type="hidden" name="assetId" value={asset._id} />
                              <input name="months" type="number" min="1" max="120" defaultValue="1" aria-label="Months" className={inputClass} />
                            </ActionForm>
                          )}
                          <ActionForm action={addMaintenanceAction} submitLabel="Add maintenance" className="space-y-2" submitClassName="!px-3 !py-1.5 !text-[9.5px]">
                            <input type="hidden" name="businessId" value={businessId} />
                            <input type="hidden" name="assetId" value={asset._id} />
                            <div className="grid grid-cols-[1fr_90px] gap-2">
                              <input name="description" required maxLength={160} placeholder="Service, repair…" className={inputClass} />
                              <input name="cost" type="number" min="0" step="0.01" placeholder="Cost" className={inputClass} />
                            </div>
                          </ActionForm>
                        </div>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Loans" description="Principal reduces the liability; interest is an expense.">
            {loanDocs.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No loans recorded.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {loanDocs.map((loan) => {
                  const next = loan.installments.filter((entry) => entry.status === "pending").slice(0, 3);
                  return (
                    <li key={loan._id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink-900">
                            {loan.lender}
                            <Badge tone={loan.status === "active" ? "sky" : "brand"}>{loan.status}</Badge>
                          </p>
                          <p className="text-[9px] font-semibold text-ink-400">
                            {loan.reference ? `${loan.reference} · ` : ""}
                            {formatPaisa(loan.principal)} at {loan.interestRate}% · {loan.tenureMonths} months
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] font-extrabold text-ink-800">{formatPaisa(loan.outstandingPrincipal)}</p>
                          <p className="text-[8.5px] font-semibold text-ink-400">outstanding</p>
                        </div>
                      </div>

                      {loan.status === "active" && accountDocs.length > 0 && (
                        <div className="space-y-1.5 rounded-xl bg-sand-50 px-2.5 py-2">
                          {next.map((installment) => (
                            <div key={installment.installmentId} className="flex flex-wrap items-center gap-2 text-[9px]">
                              <span className="min-w-0 flex-1 truncate font-semibold text-ink-600">
                                {formatDate(installment.dueDate)} · P {formatPaisa(installment.principal)} + I {formatPaisa(installment.interest)}
                              </span>
                              {canPost && (
                                <ActionForm action={payLoanAction} submitLabel="Pay" className="flex items-center gap-1.5" submitClassName="!px-2 !py-1 !text-[8.5px]">
                                  <input type="hidden" name="businessId" value={businessId} />
                                  <input type="hidden" name="loanId" value={loan._id} />
                                  <input type="hidden" name="installmentId" value={installment.installmentId} />
                                  <select name="accountId" className="h-7 rounded-lg border border-line bg-white px-1.5 text-[8.5px] font-bold text-ink-600">
                                    {accountDocs.map((account) => (
                                      <option key={account._id} value={account._id}>{account.name}</option>
                                    ))}
                                  </select>
                                </ActionForm>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard title="Add an asset" description="Cost, life and salvage value drive straight-line depreciation.">
            {canManage ? (
              <ActionForm action={createAssetAction} submitLabel="Add asset" pendingLabel="Saving…">
                <input type="hidden" name="businessId" value={businessId} />
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="col-span-2 block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Name</span>
                    <input name="name" required placeholder="Delivery scooter" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Category</span>
                    <input name="category" placeholder="Vehicle" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Purchase date</span>
                    <input name="purchaseDate" type="date" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Cost</span>
                    <input name="cost" type="number" min="0.01" step="0.01" required className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Salvage value</span>
                    <input name="salvageValue" type="number" min="0" step="0.01" defaultValue="0" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Useful life (months)</span>
                    <input name="usefulLifeMonths" type="number" min="1" max="1200" defaultValue="60" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Location</span>
                    <select name="branchId" defaultValue="" className={inputClass}>
                      <option value="">Head office</option>
                      {branchDocs.map((branch) => (
                        <option key={branch._id} value={branch._id}>{branch.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="col-span-2 block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                    <input name="notes" maxLength={300} className={inputClass} />
                  </label>
                </div>
              </ActionForm>
            ) : (
              <p className="text-[10.5px] text-ink-400">Your role cannot manage assets.</p>
            )}
          </SectionCard>

          <SectionCard title="Add a loan" description="Equal-principal schedule. Optional account books the receipt.">
            {canPost ? (
              <ActionForm action={createLoanAction} submitLabel="Record loan" pendingLabel="Saving…">
                <input type="hidden" name="businessId" value={businessId} />
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="col-span-2 block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Lender</span>
                    <input name="lender" required placeholder="NIC Asia / Sana Kisan" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Principal</span>
                    <input name="principal" type="number" min="0.01" step="0.01" required className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Interest % / year</span>
                    <input name="interestRate" type="number" min="0" max="100" step="0.01" defaultValue="0" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Start date</span>
                    <input name="startDate" type="date" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Tenure (months)</span>
                    <input name="tenureMonths" type="number" min="1" max="600" defaultValue="12" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Reference</span>
                    <input name="reference" maxLength={60} className={inputClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Received into</span>
                    <select name="accountId" defaultValue="" className={inputClass}>
                      <option value="">Register only</option>
                      {accountDocs.map((account) => (
                        <option key={account._id} value={account._id}>{account.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="col-span-2 block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Notes</span>
                    <input name="notes" maxLength={300} className={inputClass} />
                  </label>
                </div>
              </ActionForm>
            ) : (
              <p className="text-[10.5px] text-ink-400">Only confidential financial access can manage loans.</p>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
