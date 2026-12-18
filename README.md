# Saathi Business

A Nepal-first business operating system — billing/POS, inventory, purchases, orders,
khata, payments, double-entry books and tax-ready reports in one connected system.
This repository contains the marketing site, the live account system and the full
business workspace: public registration, tenant-isolated workspaces, a platform
master admin, plans and subscriptions, plus day-to-day shop operations. MongoDB is
the data store; every business's data is scoped by server-side membership checks.

## Setup

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env.local` and fill it in:

   ```ini
   MONGODB_URI=mongodb+srv://...        # Atlas, or a self-hosted replica set
                                       # (transactions require a replica set)
   MONGODB_DB=saathi_business           # optional, defaults to saathi_business
   MASTER_ADMIN_NAME=Master Admin
   MASTER_ADMIN_EMAIL=admin@saathibusiness.com
   MASTER_ADMIN_PASSWORD=<long-password>
   APP_URL=https://app.yourdomain.com   # optional, used for OAuth redirects
   GOOGLE_CLIENT_ID=...                # optional: Continue with Google
   GOOGLE_CLIENT_SECRET=...
   APPLE_CLIENT_ID=...                 # optional: Continue with Apple
   APPLE_TEAM_ID=...
   APPLE_KEY_ID=...
   APPLE_PRIVATE_KEY=...
   ```

   The master admin is created from these variables on first sign-in. Changing the
   password in `.env.local` later does **not** overwrite an existing account.
   Social sign-in buttons stay visible when unconfigured and explain what is missing.

3. Run: `npm run dev` (or `npm run build && npm start` for production)

## Build & deploy

- `npm run verify` runs lint, TypeScript, unit tests and a production build in
  one gate. It must pass before release.
- Hosting is a plain **Ubuntu VPS with PM2**. Each project on the VPS has its own
  PM2 app name and port; this app uses `saathi-business` and port 3007 by default
  (`ecosystem.config.cjs`). Change the port there if 3007 is taken.
- First deploy: `npm ci && npm run verify`, then
  `pm2 start ecosystem.config.cjs && pm2 save && pm2 startup`.
- Later deploys: `./scripts/deploy.sh` (pull, install, verify, reload, save).
- Nginx (or another reverse proxy) forwards the domain to the PM2 port and
  terminates TLS.
- MongoDB is external (Atlas or a local replica set); the app does not need
  Redis today.
- Health probe: `GET /api/health` (200 when MongoDB answers, 503 otherwise).
- Backups: `MONGODB_URI=... ./scripts/backup.sh`, then prove a restore with
  `RESTORE_MONGODB_URI=... ./scripts/restore-test.sh backups/<file>.archive.gz`.
- Production env: `MONGODB_URI` (replica set), `MASTER_ADMIN_*`, `APP_URL`.
  Provider keys (Google/Apple, Fonepay, S3, SMTP/SMS/push, IRD/CBMS) are
  optional and documented in `.env.example`.

## Routes

| Route | Who | What |
| --- | --- | --- |
| `/` | Public | Landing page |
| `/register` | Public | Create an account (email, Google or Apple) and start a 7-day trial workspace |
| `/login` | Everyone | Sign in (master admin, business admins, staff). `/login?next=/master-admin` opens the platform console after sign-in |
| `/business` | Business users | My businesses + pending/rejected request notices |
| `/business/[businessId]` | Members only | Isolated workspace dashboard: today's sales, receivables, payables, cash/bank, low stock, orders and service billing |
| `/business/[businessId]/sales` | Sales permission | Invoice register, POS billing, invoice view/print, void with reversing entries |
| `/business/[businessId]/purchases` | Purchases permission | Supplier bills, goods receipt, stock-in and input VAT |
| `/business/[businessId]/orders` | Orders permission | Quotations, advances, production status and invoice-on-fulfillment |
| `/business/[businessId]/inventory` | Inventory permission | Catalogue, pricing, stock movements and adjustments |
| `/business/[businessId]/khata` | Financials permission | Customer/supplier ledgers, receipts, payments and aging |
| `/business/[businessId]/services` | Orders permission | Recurring service contracts and periodic billing |
| `/business/[businessId]/reports` | Accounting permission | Sales/purchase registers, VAT worksheet, stock and financial reports |
| `/business/[businessId]/branches` | Team permission | Branches and branch-scoped membership |
| `/business/[businessId]/setup` | Settings permission | Onboarding: profile, tax details, operating model, modules, fiscal year, invoice branding |
| `/business/[businessId]/opening-stock` | Inventory permission | Opening stock (सुरु मौज्दात), documentation status, underbilling review trail |
| `/business/[businessId]/missing-bills` | Purchases / inventory | Missing purchase-bill recovery cases, supplier requests, escalation |
| `/business/[businessId]/opening-balances` | Financials permission | Opening balance sheet with posted trial balance |
| `/business/[businessId]/parties/[partyId]` | Members | Supplier profile: statement, credit terms, purchase/payment history, missing-bill cases |
| `/master-admin` | Master admin only | Platform overview |
| `/master-admin/requests` | Master admin only | Registration records; approve/reject older pending requests |
| `/master-admin/businesses` | Master admin only | All tenants + per-business subscription management |
| `/master-admin/users` | Master admin only | Create/disable accounts; every user's workspaces, plan and subscription status |
| `/master-admin/subscriptions` | Master admin only | All subscriptions with plan, status, trial end and monthly value |
| `/master-admin/plans` | Master admin only | Create/edit/archive subscription plans |

## How access works

- **Master admin** — provisioned from env only. Manages plans, subscriptions,
  users and business requests. No access to tenants' financial ledgers.
- **Business admin / owner** — created by the master admin, or self-registers at
  `/register` (email/password, Google or Apple). Registration auto-creates their
  tenant on a 7-day trial, so no admin approval is needed; they own it and can
  manage its team (owners/admins manage; staff/accountants are scoped).
- **Isolation** — every business page/action resolves membership on the server
  (`requireBusinessAccess`). A non-member gets a 404 and can never see another
  tenant's data, even by editing the URL.
- **Permissions** — capabilities (`sales`, `purchases`, `inventory`,
  `accounting`, `payroll`, `financials`, `team`, `settings`) come from role
  defaults, and an owner can override them per member in Team & access.
- **Branches** — every business has one main branch. Members can be limited to
  specific branches; branch-scoped requests go through `requireBranchAccess`.
- **Transactions** — sales, registration and workspace provisioning run inside
  MongoDB transactions (`withTransaction`), so they commit fully or not at all.
- **Setup & modules** — a business activates the modules it needs (POS,
  purchases, inventory, khata, orders, services, production, rentals, projects,
  online commerce) from one catalogue in `src/lib/modules.ts`. Industries are
  combinations of modules over the same customers, suppliers, payments and
  accounting engine, and navigation only shows what is activated.
- **Opening stock & legacy costs** — opening items keep the invoice cost, the
  declared actual cost and the tax-allowable view separate. The posted inventory
  value is the declared cost; underbilling gaps and missing documents stay
  visible with their evidence, and no VAT credit is posted automatically. Review
  steps (supplier, accountant, approval, tax decision, metadata correction) are
  appended to a history instead of rewriting posted values.
- **Missing bills & migration** — goods without an invoice become tracked cases
  with the owner's evidence and a supplier request; the system never fabricates
  or backdates an invoice. Opening balances for cash, bank, wallets, khata,
  staff, assets, loans and capital post as one balanced journal with a stored
  opening trial balance.
- **Catalogue & dashboard** — one `products` catalogue holds physical goods,
  raw materials, finished goods and services, with variants, barcode, brand,
  wholesale price, tax class and service pricing. Dashboard figures are
  aggregated from sales, purchases, orders, parties, stock and journal entries
  rather than typed-in summaries; unintegrated areas (Fonepay, filing deadlines)
  say so instead of showing invented data.
- **Inventory locations** — every movement can carry a branch/warehouse,
  batch, serials, expiry and source reference. `stock_balances` holds physical,
  reserved and available quantities per location; transfers, guarded
  reservations and physical counts update it atomically while the product
  total remains the sales ledger.
- **Suppliers** — party records hold supplier credit terms and notes, and each
  supplier has a statement built from purchase bills and payments, supplied
  items, and linked missing-invoice cases.
- **Purchases & customers** — a purchase posts stock-in, supplier payable or
  cash, input VAT, freight (capitalised) and other charges in one transaction;
  returns reverse stock, VAT, supplier balance and journal together. Customer
  profiles add type, price level, standing discount and payment terms, with
  sales, order and service-contract history. Invoice OCR is never posted
  without human verification.
- **POS & invoices** — checkout supports barcode scanning, mixed tender (cash,
  bank, QR, wallet, Fonepay, credit), cashier shifts reconciled against the cash
  ledger, PAN/VAT invoice types, A4/A5/58mm/80mm print layouts, sharing, and
  void-with-credit-note instead of editing or deleting a posted invoice.
- **QR payments & Customer ID** — payment requests carry the exact amount and a
  unique reference. Callbacks are signature-verified, idempotent and
  amount-checked; late, failed or duplicate payments never auto-settle. Without
  Fonepay credentials the request is an offline reference and settlement is a
  recorded manual review. Saathi Customer IDs are optional billing identities:
  only billing fields the customer shared are copied, never unrelated personal
  or health data, and a payer is never assumed to be the invoice recipient.
- **Unified payments** — `src/server/payment-ledger.ts` is the one place that
  records money: numbered payment documents, allocations to invoices/orders,
  unallocated advances, reconciliation notes and refunds, each with one
  balanced journal. Khata receipts, Fonepay settlements and order refunds post
  through it; receipts have printable payment records.
- **Production & repairs** — bills of materials and work orders consume real
  stock, book finished goods at actual cost, and keep labour/overhead visible;
  order pages show the production cost and gross margin of linked work orders.
  Repair job cards track condition, customer approval, spare parts, warranty
  and collection, with parts cost posted when consumed.
- **Recurring, projects & rentals** — service contracts bill daily through
  custom schedules with missed-cycle recovery, duplicate protection, due dates
  and overdue tracking. Projects keep milestones, invoices, expenses and margin.
  Rentals check overlapping availability, keep security deposits as a
  liability, and track extensions, late fees, damage and deposit settlement.
- **Khata & expenses** — customer and supplier pages show statements, open
  invoices, overdue amounts, credit-limit usage and one payment allocated across
  several bills. Expenses are categorised, branch/project-tagged, receipt-
  referenced, approval-gated above a threshold, and can recur on a schedule;
  sales revenue is never entered again as income.
- **Accounts, books & assets** — cash registers, bank accounts and wallets are
  sub-ledgers under the chart accounts; transfers between them never touch
  income or expense, and bank reconciliations keep statement gaps visible. The
  Books page derives P&L, balance sheet and cash flow from posted journals.
  Fixed assets depreciate straight-line into real journals, and loan installments
  split principal (liability) from interest (expense).
- **Tax & statutory registers** — tax rules are versioned by effective date with
  an official-source field and a verified flag. Purchase bills carry supplier
  PAN, domestic/imported goods, capital-goods flag, VAT eligibility, the
  taxable/exempt split and any TDS withheld. Kharid Bivaran is generated from
  those records with daily to annual presets, CSV/Excel export and print/PDF,
  while unresolved historical goods stay in a memo.
- **Sales register & compliance** — Bikri Bivaran covers every finalized invoice
  (POS, orders, services, repairs, projects, production) with customer PAN,
  taxable/exempt/zero-rated values, output VAT and matching credit-note
  adjustments. The compliance centre runs record-based checks, tracks filing
  and renewal reminders, explains verified rules in Nepali and English, and
  keeps official IRD submissions in a separate record: preparing a report is
  never shown as filed or accepted.
- **Staff, payroll & accountant portal** — employee profiles, attendance,
  leave, advances and monthly payroll with TDS/SSF rates taken from effective
  tax rules. Approval accrues payroll expense, staff payable, TDS and SSF; payment
  clears staff payable. The accountant portal lists assigned businesses, their
  review items, and closed accounting periods: once a period is closed, every
  journal dated inside it is blocked until an authorized reopen with a reason.
- **Network, analytics & notifications** — linked businesses can share an
  immutable invoice snapshot; the receiver verifies it and accepting creates an
  independent purchase in their own books (disputes go back with a note). The
  analytics page derives trends, best sellers, slow stock, margins, production,
  project and staff figures from the same ledgers. Notifications are generated
  per real event with a unique dedupe key, and external delivery goes through a
  retrying outbox that is honestly marked skipped when no provider exists.
- **Storefront & documents** — each business can publish a public `/store/[slug]`
  page with its catalogue, services, inquiry form and online ordering that lands
  in the normal order pipeline, plus a custom-domain setting. Documents are kept
  privately in S3-compatible storage with versions, links, visibility rules and
  an audit trail; downloads are signed and recorded, and pending or flagged
  malware scans are blocked.
- **Platform console** — the master admin manages announcements, merchant support
  requests, integration availability switches, a maintenance banner and
  version-controlled schema migrations. Platform subscription revenue stays
  separate from merchant payments, and platform staff have no access to merchant
  ledgers.
- **Interface** — responsive shell with a scrollable pinned sidebar, English/
  Nepali navigation (switch in the workspace header), Nepal-time dates with BS
  and AD shown in the header, NPR money, a simple shopkeeper mode, and accessible
  navigation (skip link, `aria-current`). Dark mode and full Nepali translation
  are still pending.
- **Central engine** — every money path uses `withTransaction`, the single
  `postJournal` engine and the shared payment ledger. Order reservations hold
  available stock and are released on fulfillment/cancellation, production
  shows work-in-progress value, and the compliance centre runs cross-module
  integrity checks (paid bounds, allocation sums, invoice–journal links,
  unsettled verified QR payments, negative location balances).
- **Quotations & advances** — the Bivaran pages separate recognized invoices,
  credit notes/returns, non-taxable quotations and held advances. A quotation is
  an order-shaped document that never moves stock or posts revenue; approved
  ones convert into an order, project or service contract. Payments are
  classified as invoice payments, customer advances, supplier advances or
  refundable deposits, and the Advances page applies or refunds held credit
  while deposits stay liabilities.
- **Returns & activity** — one reversal register gathers sale credit notes,
  purchase returns, cancelled orders with their actual refund payment, payment
  refunds and deposit settlements, each referencing its original document. The
  activity timeline shows access changes, invoice corrections, stock
  adjustments, reconciliations, payroll, period locks and document events with
  actor and time.
- **Assistant & jobs** — the assistant answers plain-language questions only
  from recorded data and verified stored tax rules (never inventing figures or
  law) and cannot modify transactions. Businesses publish vacancies to a public
  jobs board, screen applicants, and convert a hired applicant into an employee
  profile; public application data stays separate from payroll records.

## Data model (MongoDB collections)

Platform: `users`, `businesses`, `branches`, `memberships`, `plans`, `subscriptions`,
`sessions`, `business_requests`, `audit_events`.

Operations (all tenant-scoped): `products`, `parties`, `stock_movements`, `purchases`,
`sales`, `payments`, `orders`, `accounts`, `journals`, `sequences`, `service_contracts`,
`billing_occurrences`, `opening_stock`, `stock_balances`, `opening_balances`,
`missing_bill_cases`, `boms`, `work_orders`, `repair_jobs`, `projects`, `rentals`,
`expenses`, `recurring_expenses`, `financial_accounts`, `bank_reconciliations`,
`fixed_assets`, `loans`, `tax_rules`, `compliance_events`, `compliance_submissions`,
`employees`, `attendance`, `leave_requests`, `salary_advances`, `payroll_runs`,
`accounting_periods`, `network_links`, `shared_invoices`, `notifications`,
`notification_outbox`, `business_websites`, `website_inquiries`, `documents`.

Indexes (unique email/code/slug, tenant-scoped membership, invoice and order numbers,
supplier invoice deduplication) are created automatically on first connection.

Money is stored as exact integer paisa and the data layer uses the official
MongoDB driver (not Mongoose). Schema changes live in `src/server/migrations.ts`
and are applied from the platform console, so every migration is versioned and
recorded in `schema_migrations`.

## Verification

`npm run lint`, `npx tsc --noEmit`, `npm run build` must pass before release.
`npm test` runs the unit tests and `npm run verify` runs all of them together.
Security, retention and reliability notes live in `docs/SECURITY.md`.
#   s a a t h i b u s i n e s s  
 #   s a a t h i b u s i n e s s  
 #   s a a t h i b u s i n e s s  
 