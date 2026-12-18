import "server-only";

import { collections } from "@/lib/collections";
import { getBalanceSheet } from "@/server/operations";

export interface ComplianceCheck {
  key: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
  href: string;
}

/**
 * Read-only checks over real records. They point at where the issue lives and
 * never change data by themselves.
 */
export async function getComplianceChecks(
  businessId: string,
): Promise<ComplianceCheck[]> {
  const {
    bankReconciliations,
    businesses,
    journals,
    missingBillCases,
    openingStock,
    parties,
    paymentIntents,
    payments,
    purchases,
    sales,
    stockBalances,
  } = await collections();

  const business = await businesses.findOne({ _id: businessId });
  if (!business) throw new Error("Business not found.");

  const checks: ComplianceCheck[] = [];

  const vatMissing = business.panVatStatus === "vat" && !business.vatNumber;
  const panMissing = business.panVatStatus === "pan" && !business.pan;
  checks.push({
    key: "tax_profile",
    label: "PAN / VAT profile",
    status: vatMissing ? "fail" : panMissing ? "warn" : "pass",
    detail: vatMissing
      ? "Marked VAT-registered but no VAT number is stored."
      : panMissing
        ? "PAN status chosen but no PAN number is stored."
        : `Status: ${business.panVatStatus ?? "not set"}${business.vatNumber ? ` · VAT ${business.vatNumber}` : ""}.`,
    href: `/business/${businessId}/settings`,
  });

  const missingPartyPan = await parties.countDocuments({
    businessId,
    roles: { $in: ["supplier", "customer"] },
    $or: [{ pan: "" }, { pan: { $exists: false } }],
  });
  checks.push({
    key: "party_pan",
    label: "Supplier / customer PAN details",
    status: missingPartyPan > 0 ? "warn" : "pass",
    detail:
      missingPartyPan > 0
        ? `${missingPartyPan} contact${missingPartyPan === 1 ? "" : "s"} have no PAN recorded.`
        : "Every supplier and customer has a PAN on file.",
    href: `/business/${businessId}/khata`,
  });

  const missingSupplierPan = await purchases.countDocuments({
    businessId,
    taxAmount: { $gt: 0 },
    $or: [{ supplierPan: "" }, { supplierPan: { $exists: false } }],
  });
  checks.push({
    key: "purchase_supplier_pan",
    label: "VAT purchases with supplier PAN",
    status: missingSupplierPan > 0 ? "warn" : "pass",
    detail:
      missingSupplierPan > 0
        ? `${missingSupplierPan} VAT-bearing purchase${missingSupplierPan === 1 ? "" : "s"} lack the supplier PAN needed for the register.`
        : "All VAT purchases carry a supplier PAN.",
    href: `/business/${businessId}/kharid-bivaran`,
  });

  const unsupportedVat = await purchases.countDocuments({
    businessId,
    taxAmount: { $gt: 0 },
    inputVatEligible: { $ne: false },
    $or: [{ supplierPan: "" }, { supplierPan: { $exists: false } }],
  });
  checks.push({
    key: "unsupported_vat",
    label: "Supported input-VAT claims",
    status: unsupportedVat > 0 ? "warn" : "pass",
    detail:
      unsupportedVat > 0
        ? `${unsupportedVat} purchase${unsupportedVat === 1 ? "" : "s"} claim input VAT without a supplier PAN.`
        : "No input-VAT claim is missing its supplier PAN.",
    href: `/business/${businessId}/kharid-bivaran`,
  });

  const year = new Date().getFullYear();
  const invoiceDocs = await sales
    .find({ businessId, invoiceNumber: { $regex: `^INV-${year}-` } })
    .project({ invoiceNumber: 1 })
    .toArray();
  const numbers = invoiceDocs
    .map((doc) => Number(doc.invoiceNumber.split("-")[2]))
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  let gaps = 0;
  for (let index = 1; index < numbers.length; index += 1) {
    gaps += Math.max(0, numbers[index] - numbers[index - 1] - 1);
  }
  checks.push({
    key: "invoice_gaps",
    label: "Sales invoice numbering",
    status: gaps > 0 ? "warn" : "pass",
    detail:
      gaps > 0
        ? `${gaps} invoice number${gaps === 1 ? "" : "s"} are missing in ${year}. Check voided or failed posts.`
        : `No gaps found in ${year} sales invoice numbers.`,
    href: `/business/${businessId}/sales`,
  });

  const reconciliationDocs = await bankReconciliations
    .find({ businessId })
    .sort({ statementDate: -1 })
    .toArray();
  const seen = new Set<string>();
  const openReconciliations = reconciliationDocs.filter((doc) => {
    if (seen.has(doc.accountId)) return false;
    seen.add(doc.accountId);
    return doc.difference !== 0;
  });
  checks.push({
    key: "bank_reconciliation",
    label: "Bank / wallet reconciliation",
    status: openReconciliations.length > 0 ? "warn" : "pass",
    detail:
      openReconciliations.length > 0
        ? `${openReconciliations.length} account${openReconciliations.length === 1 ? "" : "s"} have an unexplained statement difference.`
        : "Latest statement for each account matches the books.",
    href: `/business/${businessId}/accounts`,
  });

  const unreconciledPayments = await payments.countDocuments({
    businessId,
    reconciledAt: null,
  });
  checks.push({
    key: "payment_reconciliation",
    label: "Payment reconciliation",
    status: unreconciledPayments > 0 ? "warn" : "pass",
    detail:
      unreconciledPayments > 0
        ? `${unreconciledPayments} payment${unreconciledPayments === 1 ? "" : "s"} are not checked against a statement.`
        : "Every payment is reconciled.",
    href: `/business/${businessId}/payments`,
  });

  const openMissing = await missingBillCases.countDocuments({
    businessId,
    status: { $nin: ["resolved"] },
  });
  checks.push({
    key: "missing_bills",
    label: "Missing purchase bills",
    status: openMissing > 0 ? "warn" : "pass",
    detail:
      openMissing > 0
        ? `${openMissing} case${openMissing === 1 ? "" : "s"} still need documentation.`
        : "No unresolved missing-bill cases.",
    href: `/business/${businessId}/missing-bills`,
  });

  const unverifiedOpening = await openingStock.countDocuments({
    businessId,
    verificationStatus: { $ne: "approved" },
    discrepancy: { $ne: 0 },
  });
  checks.push({
    key: "opening_stock_review",
    label: "Opening stock discrepancies",
    status: unverifiedOpening > 0 ? "warn" : "pass",
    detail:
      unverifiedOpening > 0
        ? `${unverifiedOpening} opening item${unverifiedOpening === 1 ? "" : "s"} have an unreviewed cost gap.`
        : "Open cost gaps are reviewed.",
    href: `/business/${businessId}/opening-stock`,
  });

  const sheet = await getBalanceSheet(businessId);
  checks.push({
    key: "books_balance",
    label: "Books balance",
    status: sheet.difference === 0 ? "pass" : "fail",
    detail:
      sheet.difference === 0
        ? "Assets = liabilities + equity in the balance sheet."
        : `Balance sheet is off by ${(sheet.difference / 100).toFixed(2)}.`,
    href: `/business/${businessId}/books`,
  });

  // ---- Cross-module synchronization --------------------------------------

  const badSales = await sales.countDocuments({
    businessId,
    $or: [{ $expr: { $gt: ["$paidAmount", "$total"] } }, { paidAmount: { $lt: 0 } }],
  });
  checks.push({
    key: "sale_paid_bounds",
    label: "Invoice paid amounts",
    status: badSales > 0 ? "fail" : "pass",
    detail:
      badSales > 0
        ? `${badSales} invoice${badSales === 1 ? "" : "s"} have a paid amount above the total or below zero.`
        : "No invoice is overpaid or negative.",
    href: `/business/${businessId}/sales`,
  });

  const numberedPayments = await payments
    .find({ businessId, number: { $exists: true } })
    .sort({ date: -1 })
    .limit(1000)
    .toArray();
  const badPayments = numberedPayments.filter((payment) => {
    const allocated = (payment.allocations ?? []).reduce(
      (sum, allocation) => sum + allocation.amount,
      0,
    );
    const unallocated = payment.unallocatedAmount ?? 0;
    return payment.direction === "in" && allocated + unallocated !== payment.amount;
  });
  checks.push({
    key: "payment_allocation",
    label: "Payment allocations",
    status: badPayments.length > 0 ? "fail" : "pass",
    detail:
      badPayments.length > 0
        ? `${badPayments.length} receipt${badPayments.length === 1 ? "" : "s"} do not add up to their allocated + unallocated amounts.`
        : "Every recent receipt equals its allocations plus held credit.",
    href: `/business/${businessId}/payments`,
  });

  const recentSales = await sales
    .find({ businessId, status: "posted" })
    .sort({ date: -1 })
    .limit(200)
    .project({ _id: 1 })
    .toArray();
  const saleIds = recentSales.map((sale) => sale._id);
  const journalSources = await journals
    .aggregate<{ _id: string }>([
      { $match: { businessId, sourceType: "sale", sourceId: { $in: saleIds } } },
      { $group: { _id: "$sourceId" } },
    ])
    .toArray();
  const journaled = new Set(journalSources.map((row) => row._id));
  const missingJournals = saleIds.filter((id) => !journaled.has(id)).length;
  checks.push({
    key: "sale_journal_link",
    label: "Invoices linked to journals",
    status: missingJournals > 0 ? "fail" : "pass",
    detail:
      missingJournals > 0
        ? `${missingJournals} recent invoice${missingJournals === 1 ? "" : "s"} have no accounting entry.`
        : "The last 200 posted invoices all have a journal.",
    href: `/business/${businessId}/books`,
  });

  const stuckIntents = await paymentIntents.countDocuments({
    businessId,
    status: "paid",
    settledAt: null,
    paidAt: { $lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
  });
  checks.push({
    key: "qr_unsettled",
    label: "Verified QR payments settled",
    status: stuckIntents > 0 ? "warn" : "pass",
    detail:
      stuckIntents > 0
        ? `${stuckIntents} verified QR payment${stuckIntents === 1 ? "" : "s"} are still unsettled after a day.`
        : "No verified QR payment is waiting to settle.",
    href: `/business/${businessId}/sales`,
  });

  const negativeBalances = await stockBalances.countDocuments({
    businessId,
    $or: [{ qty: { $lt: 0 } }, { reservedQty: { $lt: 0 } }],
  });
  checks.push({
    key: "stock_balance_negative",
    label: "Location stock balances",
    status: negativeBalances > 0 ? "warn" : "pass",
    detail:
      negativeBalances > 0
        ? `${negativeBalances} branch balance${negativeBalances === 1 ? " is" : "s are"} negative; review transfers and counts.`
        : "No negative branch or reserved quantities.",
    href: `/business/${businessId}/inventory`,
  });

  return checks;
}
