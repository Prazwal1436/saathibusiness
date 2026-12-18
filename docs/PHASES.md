# Saathi Business — implementation status

This file tracks what exists in this repository against the product proposal
(`Saathi_Business_Development_Proposal_v1.1.pdf`). The proposal's phases are
review gates; this is the current state, not a claim that every phase is done.

## Platform

- Multi-tenant businesses, memberships, branches, role defaults + per-member
  permission overrides, append-only audit events.
- Email/password, Google and Apple sign-in. New accounts get a business
  workspace and a 7-day trial automatically (no admin approval).
- Master admin console: businesses, users, subscriptions, plans, registration
  records, per-business subscription management.
- Tenant isolation is resolved server-side from membership on every page and
  action (`requireBusinessAccess`, `requireBranchAccess`).

## Business operations implemented

| Area | Implemented |
| --- | --- |
| Catalogue & inventory | Products, SKU, units, tax rate, reorder level, weighted-average cost, stock movement ledger, manual adjustments with journals |
| Purchases | Supplier bill, duplicate invoice-number check, stock-in, input VAT, cash/credit/bank, supplier payable |
| Sales / POS | Line billing, discounts, VAT, atomic invoice series, stock-out + COGS journal, cash/bank/QR/credit, immutable invoice, void with reversing journal and stock restore |
| Khata | Customers/suppliers, receivable/payable balances, receipts and payments, opening balances posted to equity |
| Payments | Cash/bank/QR receipts and payments, optional allocation to an invoice, expense recording |
| Orders | Order/quote capture, advance (held as a liability), status lifecycle, fulfillment lock, fulfill → invoice |
| Recurring services | Service contracts, intervals, per-period billing occurrences (unique per period), pause/end |
| Accounting | Per-tenant chart of accounts, balanced immutable journals, trial balance, P&L, balance sheet, VAT worksheet |
| Reports | Sales/purchase registers, VAT, stock, trial balance, P&L, balance sheet, date ranges |
| Dashboard | Today/month sales, receivables, payables, cash/bank, low stock, open orders, pending service bills |

## Deliberately not implemented yet (proposal later phases / external gates)

- Fonepay dynamic QR verification, settlement import and refunds. The QR
  payment option records the method only; no live provider call is made.
  Live integration needs official API docs, sandbox and merchant credentials.
- Opening-balance import, legacy stock cases and underbilling reconciliation
  workflow.
- Purchase order → goods receipt workflow, supplier network, purchase returns
  and landed costs.
- Credit/debit notes, quotation/proforma documents, delivery challans,
  58/80 mm print layouts, digital receipt wallet and customer identity QR.
- Tax-period close, versioned tax rule engine, report snapshots/exports and
  filing references. Reports are working papers, never marked as filed.
- Accountant portal, payroll/attendance/SSF/TDS, assets and depreciation,
  public website/catalogue, offline posting.
- IRD electronic billing / CBMS certification and any statutory filing.

## Architectural decisions

- **MongoDB** (driver-based repositories) is used instead of the proposal's
  suggested PostgreSQL + Prisma. Multi-tenancy is enforced by explicit
  `businessId` filters plus server-side membership checks, and Mongo
  transactions are used where the deployment supports them.
- Money is stored as **integer paisa**, never floating-point rupees
  (`src/lib/money.ts`).
- Invoice numbers come from an **atomic per-tenant sequence**
  (`src/server/sequences.ts`), so concurrent checkout cannot duplicate one.
- Posted documents are never edited in place; corrections use void/reversal
  entries and new documents.

## Compliance notes

Tax rates are per product and reports are generated from posted documents, but
current VAT formats, invoice fields, thresholds and filing rules must be
verified with a CA and IRD before use in production. Invoice numbering policy
is a legal decision and the current `INV-<year>-<sequence>` format is
provisional.
