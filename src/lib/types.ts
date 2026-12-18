export type UserRole = "master_admin" | "business_admin" | "staff";
export type MembershipRole = "owner" | "admin" | "staff" | "accountant";

/**
 * Action-level capabilities. Roles provide defaults
 * (see src/lib/permissions.ts) and a membership may override them.
 */
export type PermissionKey =
  | "sales"
  | "purchases"
  | "inventory"
  | "accounting"
  | "payroll"
  | "financials"
  | "team"
  | "settings";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "cancelled";
export type PlanStatus = "active" | "archived";

export type AuthProvider = "password" | "google" | "apple";

/** How a business describes itself; drives the recommended module set. */
export type OperatingModel =
  | "retail"
  | "wholesale"
  | "manufacturing"
  | "made_to_order"
  | "repairs"
  | "recurring_services"
  | "professional_services"
  | "project_based"
  | "rentals"
  | "online_commerce";

/** A feature area a business can activate. See src/lib/modules.ts. */
export type ModuleKey =
  | "pos"
  | "purchases"
  | "inventory"
  | "khata"
  | "orders"
  | "services"
  | "manufacturing"
  | "rentals"
  | "projects"
  | "ecommerce"
  | "repairs"
  | "reports";

export type PanVatStatus = "unregistered" | "pan" | "vat";

export interface UserDoc {
  _id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  status: "active" | "disabled";
  provider?: AuthProvider;
  avatarUrl?: string;
  oauth?: Partial<Record<"google" | "apple", string>>;
  createdAt: Date;
  updatedAt: Date;
}

export interface BusinessDoc {
  _id: string;
  name: string;
  /** Registered legal name when it differs from the trading name. */
  legalName?: string;
  slug: string;
  pan: string;
  address: string;
  phone?: string;
  email?: string;
  panVatStatus?: PanVatStatus;
  vatNumber?: string;
  registrationAuthority?: string;
  registrationNumber?: string;
  /** Primary operating model chosen at setup. */
  category?: OperatingModel;
  /**
   * Activated modules. Missing means every module (legacy workspaces);
   * an explicit list means only those areas are shown.
   */
  modules?: ModuleKey[];
  /** 1-12. Nepal's fiscal year starts in Shrawan (month 7). */
  fiscalYearStartMonth?: number;
  invoicePrefix?: string;
  invoiceFooter?: string;
  onboarding?: {
    existingBusiness: boolean;
    completedAt: Date | null;
  };
  /** Out-of-app delivery preferences; in-app is always on. */
  notificationPrefs?: NotificationPrefs;
  status: "active" | "suspended";
  createdAt: Date;
  updatedAt: Date;
}

export interface MembershipDoc {
  _id: string;
  userId: string;
  businessId: string;
  role: MembershipRole;
  /**
   * Branches this member may work in. Missing or empty means every branch of
   * the business (still never another tenant).
   */
  branchIds?: string[];
  /**
   * Explicit capability override. Missing means the role defaults apply; an
   * empty array means no extra capabilities beyond their role's mandatory ones.
   */
  permissions?: PermissionKey[];
  /** Shopkeeper-simple navigation or the full professional workspace. */
  uiMode?: "simple" | "full";
  /** Append-only record of access changes for this membership. */
  history?: MembershipHistoryEntry[];
  createdAt: Date;
}

export interface MembershipHistoryEntry {
  at: Date;
  actorUserId: string;
  action: string;
  note: string;
  before: string;
  after: string;
}

export interface BranchDoc {
  _id: string;
  businessId: string;
  name: string;
  /** Short unique code per business, e.g. MAIN or BTM. */
  code: string;
  /** A selling/service location or a stock warehouse. */
  kind?: "branch" | "warehouse";
  address: string;
  phone: string;
  /** Exactly one main branch per business. It cannot be deactivated. */
  isMain: boolean;
  status: "active" | "inactive";
  createdAt: Date;
  updatedAt: Date;
}

export interface PlanDoc {
  _id: string;
  name: string;
  code: string;
  description: string;
  priceNpr: number;
  interval: "monthly" | "yearly";
  maxUsers: number;
  maxBranches: number;
  features: string[];
  status: PlanStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubscriptionDoc {
  _id: string;
  businessId: string;
  planId: string;
  status: SubscriptionStatus;
  seats: number;
  startedAt: Date;
  renewsAt: Date | null;
  /** When the 7-day starter trial ends. Null for subscriptions without a trial. */
  trialEndsAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SessionDoc {
  _id: string;
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  createdAt: Date;
}

export type BusinessRequestStatus = "pending" | "approved" | "rejected";

export interface BusinessRequestDoc {
  _id: string;
  userId: string;
  contactName: string;
  email: string;
  phone: string;
  businessName: string;
  businessType: string;
  pan: string;
  address: string;
  planId: string | null;
  message: string;
  status: BusinessRequestStatus;
  createdBusinessId: string | null;
  reviewReason: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuditDoc {
  _id: string;
  /** Tenant this activity belongs to. Older entries may not have it. */
  businessId?: string;
  actorUserId: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  meta?: Record<string, unknown>;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Business operations. Every document below is tenant-owned (businessId) and
// every money field is an integer number of paisa (see src/lib/money.ts).
// ---------------------------------------------------------------------------

export type PartyRole = "customer" | "supplier";

export type ProductKind = "product" | "service" | "raw_material" | "finished_good";
export type ServicePriceType = "fixed" | "variable" | "hourly" | "recurring";

export interface ProductDoc {
  _id: string;
  businessId: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  salePrice: number;
  purchasePrice: number;
  /** Average cost of stock on hand, in paisa. */
  avgCost: number;
  taxRate: number;
  stockQty: number;
  reorderLevel: number;
  /** Missing on old records; treat as "product". */
  kind?: ProductKind;
  brand?: string;
  barcode?: string;
  /** Paisa. Falls back to salePrice when empty. */
  wholesalePrice?: number;
  imageUrl?: string;
  /** Parent product when this row is a variant. */
  parentId?: string | null;
  variantLabel?: string;
  /** How a service is priced. Ignored for physical goods. */
  servicePriceType?: ServicePriceType;
  /** Human-readable tax class, e.g. "VAT 13%", "Exempt", "Zero-rated". */
  taxClassification?: string;
  /** Services do not hold stock even though they share the catalogue. */
  trackStock?: boolean;
  status: "active" | "archived";
  createdAt: Date;
  updatedAt: Date;
}

export interface PartyDoc {
  _id: string;
  businessId: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  pan: string;
  roles: PartyRole[];
  /** Receivable (+) or payable (-) balance in paisa. */
  balance: number;
  /** Supplier-specific profile fields. */
  contactName?: string;
  /** Agreed supplier credit days. */
  creditDays?: number;
  /** Supplier credit limit in paisa. */
  creditLimit?: number;
  supplierNotes?: string;
  /** Customer-specific profile fields. */
  customerType?: "individual" | "business" | "walk_in" | "regular";
  priceLevel?: "retail" | "wholesale";
  /** Standing customer discount, 0-100. */
  discountPercent?: number;
  paymentTermsDays?: number;
  customerNotes?: string;
  /** Optional link to a Saathi Customer ID billing identity. */
  saathiCustomerId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type StockMovementType =
  | "opening"
  | "purchase"
  | "sale"
  | "purchase_return"
  | "sale_return"
  | "adjustment"
  | "transfer_in"
  | "transfer_out"
  | "reservation"
  | "reservation_release"
  | "production_consumption"
  | "production_output"
  | "repair_part"
  | "damage"
  | "expiry";

export interface StockMovementDoc {
  _id: string;
  businessId: string;
  /** Location that moved. Older movements may not have one. */
  branchId?: string | null;
  productId: string;
  productName: string;
  type: StockMovementType;
  /** Signed quantity: positive in, negative out. 0 for reservations. */
  qty: number;
  /** Quantity held/reserved by this movement (reservation types only). */
  reservedQty?: number;
  unitCost: number;
  batchNo?: string;
  serialNumbers?: string[];
  expiryDate?: Date | null;
  referenceType: "purchase" | "sale" | "order" | "manual" | "transfer" | "production";
  referenceId: string | null;
  /** Human-readable source, e.g. INV-2026-0001 or TRF-2026-0001. */
  referenceNumber?: string;
  note: string;
  createdAt: Date;
  createdBy: string;
}

/**
 * Physical and reserved quantity for one product at one branch/warehouse.
 * `available` is derived as qty - reservedQty, never stored separately.
 */
export interface StockBalanceDoc {
  _id: string;
  businessId: string;
  branchId: string;
  productId: string;
  productName: string;
  /** Physical quantity on hand at this location. */
  qty: number;
  /** Held for orders or other commitments. */
  reservedQty: number;
  avgCost: number;
  updatedAt: Date;
}

/**
 * How well an opening-stock item is supported by paper.
 * - fully_documented: invoice matches what was paid
 * - partially_documented: some evidence, gaps remain
 * - undocumented: no purchase invoice
 * - underbilled: invoice shows less than what was actually paid
 */
export type StockDocumentationStatus =
  | "fully_documented"
  | "partially_documented"
  | "undocumented"
  | "underbilled";

export type StockVerificationStatus =
  | "unverified"
  | "supplier_confirmed"
  | "accountant_reviewed"
  | "approved"
  | "rejected";

/** Whether the documented cost may support a tax claim. Never auto-credited. */
export type TaxEligibility = "eligible" | "ineligible" | "needs_review";

export interface OpeningStockReview {
  at: Date;
  actorUserId: string;
  actorRole: string;
  action:
    | "supplier_confirm"
    | "accountant_review"
    | "approve"
    | "reject"
    | "tax_review"
    | "correction";
  note: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

/**
 * One opening-stock item recorded before regular operations. Keeps the
 * documented invoice cost, the declared actual cost and the tax-allowable
 * view separate; the posted inventory value is the declared (commercial) cost.
 */
export interface OpeningStockDoc {
  _id: string;
  businessId: string;
  branchId: string | null;
  reference: string;
  date: Date;
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  qty: number;
  salePrice: number;
  /** Paisa per unit shown on the supplier invoice. */
  documentedUnitCost: number;
  /** Paisa per unit the owner says they actually paid. */
  declaredUnitCost: number;
  taxRate: number;
  supplierId: string | null;
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: Date | null;
  /** Notes on bills, photos, messages or other supporting evidence. */
  evidence: string;
  documentationStatus: StockDocumentationStatus;
  verificationStatus: StockVerificationStatus;
  taxEligibility: TaxEligibility;
  notes: string;
  documentedValue: number;
  declaredValue: number;
  /** declaredValue - documentedValue, in paisa. Never auto-posted as VAT. */
  discrepancy: number;
  /** Documented value for lines whose tax evidence is acceptable. */
  taxAllowableValue: number;
  reviewLog: OpeningStockReview[];
  createdAt: Date;
  createdBy: string;
}

/**
 * Goods held without a valid purchase invoice. A case tracks the evidence and
 * the supplier request; it never produces an invoice by itself.
 */
export type MissingBillStatus =
  | "open"
  | "invoice_requested"
  | "supplier_responded"
  | "partially_resolved"
  | "resolved"
  | "unresolved"
  | "escalated";

export interface MissingBillLog {
  at: Date;
  actorUserId: string;
  actorRole: string;
  action:
    | "declare"
    | "request_invoice"
    | "supplier_response"
    | "escalate"
    | "resolve"
    | "reopen";
  note: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

export interface MissingBillCaseDoc {
  _id: string;
  businessId: string;
  reference: string;
  productId: string | null;
  productName: string;
  qty: number;
  /** Approximate cost per unit in paisa, as remembered by the owner. */
  estimatedUnitCost: number;
  purchasePeriodFrom: Date | null;
  purchasePeriodTo: Date | null;
  supplierId: string | null;
  supplierName: string;
  supplierContact: string;
  khataReference: string;
  paymentEvidence: string;
  deliveryReceipt: string;
  otherEvidence: string;
  status: MissingBillStatus;
  invoiceRequestedAt: Date | null;
  receivedInvoiceNumber: string;
  receivedInvoiceDate: Date | null;
  taxEligibility: TaxEligibility;
  resolutionNote: string;
  caseLog: MissingBillLog[];
  createdAt: Date;
  createdBy: string;
  updatedAt: Date;
}

/** Categories offered when migrating an existing business's position. */
export type OpeningBalanceCategory =
  | "cash"
  | "bank"
  | "wallet"
  | "receivable"
  | "payable"
  | "staff"
  | "inventory"
  | "fixed_asset"
  | "loan"
  | "capital";

export interface OpeningBalanceLine {
  lineId: string;
  category: OpeningBalanceCategory;
  label: string;
  accountCode: string;
  accountName: string;
  /** Positive paisa amount on the chosen side. */
  amount: number;
  side: "debit" | "credit";
  note: string;
}

export interface OpeningBalanceDoc {
  _id: string;
  businessId: string;
  reference: string;
  date: Date;
  lines: OpeningBalanceLine[];
  totalDebit: number;
  totalCredit: number;
  /** Difference posted to owner's equity, when the user asked for it. */
  balancedToEquity: number;
  notes: string;
  createdAt: Date;
  createdBy: string;
}

export interface DocumentLine {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  taxRate: number;
  /** Tax class copied from the catalogue at posting time. */
  taxClassification?: string;
  discount: number;
  /** Net line amount before tax, in paisa. */
  amount: number;
  taxAmount: number;
  total: number;
  /** Cost per unit captured when stock left (sales), in paisa. */
  unitCost?: number;
}

export type PaymentMethod =
  | "cash"
  | "bank"
  | "qr"
  | "wallet"
  | "fonepay"
  | "credit";

/** One tender inside a possibly mixed payment. */
export interface SalePaymentSplit {
  method: PaymentMethod;
  amount: number;
}

export interface PurchaseDoc {
  _id: string;
  businessId: string;
  /** Receiving location. */
  branchId?: string | null;
  supplierId: string | null;
  supplierName: string;
  invoiceNumber: string;
  /** Date printed on the supplier's invoice, when different from `date`. */
  supplierInvoiceDate?: Date | null;
  date: Date;
  lines: DocumentLine[];
  subtotal: number;
  taxAmount: number;
  discount: number;
  /** Freight and other charges included in the total. */
  transportCost?: number;
  otherCharges?: number;
  total: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  /** Derived from paidAmount vs total at posting time. */
  paymentStatus?: "paid" | "partial" | "credit";
  dueDate?: Date | null;
  /** A return document reverses a posted purchase. */
  kind?: "purchase" | "return";
  relatedPurchaseId?: string | null;
  /** Supplier PAN/VAT at the time of the bill (statutory register). */
  supplierPan?: string;
  goodsType?: "domestic" | "imported";
  capitalGoods?: boolean;
  /** Whether the input VAT may be claimed (a valid tax invoice exists). */
  inputVatEligible?: boolean;
  /** Purchase value without VAT that carries no VAT. */
  exemptAmount?: number;
  /** Purchase value without VAT that carries VAT. */
  taxableAmount?: number;
  /** TDS withheld from this bill, if any. */
  tdsRate?: number;
  tdsSection?: string;
  tdsAmount?: number;
  tdsPostedAt?: Date | null;
  notes: string;
  createdAt: Date;
  createdBy: string;
}

export interface SaleDoc {
  _id: string;
  businessId: string;
  /** Selling location. */
  branchId?: string | null;
  customerId: string | null;
  customerName: string;
  invoiceNumber: string;
  date: Date;
  lines: DocumentLine[];
  subtotal: number;
  taxAmount: number;
  discount: number;
  total: number;
  paidAmount: number;
  /** Portion of paidAmount settled from a customer advance, in paisa. */
  advanceApplied?: number;
  /** Cost of goods sold posted with this invoice, in paisa. */
  cogsTotal?: number;
  paymentMethod: PaymentMethod;
  /** How the invoice was tendered. Missing on older single-method sales. */
  paymentSplits?: SalePaymentSplit[];
  /** PAN bill or VAT tax invoice, decided from the business's tax status. */
  invoiceType?: "pan_bill" | "vat_invoice";
  /** Customer PAN/VAT at the time of the invoice, for the sales register. */
  customerPan?: string;
  /** Sales value with no VAT (rate 0, not zero-rated). */
  exemptAmount?: number;
  /** Sales value at 0% because it is zero-rated. */
  zeroRatedAmount?: number;
  status: "posted" | "void";
  /** Filled when the invoice is voided: an appended, auditable correction. */
  voidReason?: string;
  creditNoteNumber?: string | null;
  voidedAt?: Date | null;
  voidedBy?: string | null;
  notes: string;
  createdAt: Date;
  createdBy: string;
}

export type PaymentKind =
  | "receipt"
  | "payment"
  | "advance"
  | "deposit"
  | "installment"
  | "milestone"
  | "refund"
  | "expense";

/** Where a payment was applied. Amounts never post revenue twice. */
export interface PaymentAllocation {
  targetType: "sale" | "purchase" | "order" | "service_contract" | "project" | "advance";
  targetId: string | null;
  targetNumber: string;
  amount: number;
}

export interface PaymentDoc {
  _id: string;
  businessId: string;
  /** Human number, unique per business: PAY-2026-0001. */
  number?: string;
  partyId: string | null;
  partyName: string;
  direction: "in" | "out";
  amount: number;
  method: "cash" | "bank" | "qr" | "wallet" | "fonepay";
  kind?: PaymentKind;
  /** What the money represents, for the advance/deposit register. */
  classification?:
    | "invoice_payment"
    | "customer_advance"
    | "refundable_deposit"
    | "supplier_advance"
    | "other";
  /** How the amount was applied against invoices/orders/contracts. */
  allocations?: PaymentAllocation[];
  /** Customer credit or supplier advance not yet applied. */
  unallocatedAmount?: number;
  providerReference?: string;
  refundOf?: string | null;
  reconciledAt?: Date | null;
  reconciledBy?: string | null;
  reconciliationNote?: string;
  referenceType: "sale" | "purchase" | "order" | "manual";
  referenceId: string | null;
  note: string;
  date: Date;
  createdAt: Date;
  createdBy: string;
}

/**
 * A cashier's counter session. Expected cash is derived from the cash ledger
 * during the session, never typed in; only the counted amount is entered.
 */
export interface CashierShiftDoc {
  _id: string;
  businessId: string;
  branchId: string | null;
  cashierUserId: string;
  cashierName: string;
  status: "open" | "closed";
  openedAt: Date;
  openingFloat: number;
  closedAt: Date | null;
  countedCash: number | null;
  expectedCash: number | null;
  /** countedCash - expectedCash. Negative means the drawer is short. */
  variance: number | null;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

export type PaymentIntentStatus =
  | "pending"
  | "paid"
  | "expired"
  | "failed"
  | "refunded";

export interface PaymentIntentCallback {
  at: Date;
  reference: string;
  amount: number;
  transactionId: string;
  providerStatus: string;
  outcome: "accepted" | "duplicate" | "rejected" | "late" | "failed";
  note: string;
}

/**
 * A transaction-specific QR request. Saathi coordinates the reference and
 * status; merchant funds settle directly to the merchant's own account and
 * are never held by the platform.
 */
export interface PaymentIntentDoc {
  _id: string;
  businessId: string;
  saleId: string | null;
  partyId: string | null;
  amount: number;
  /** Unique payment reference encoded in the QR. */
  reference: string;
  provider: "fonepay" | "manual";
  status: PaymentIntentStatus;
  qrPayload: string;
  expiresAt: Date;
  paidAt: Date | null;
  settledAt: Date | null;
  /** Portion settled against the invoice and as a customer advance. */
  appliedAmount: number;
  advanceAmount: number;
  providerTransactionId: string;
  callbacks: PaymentIntentCallback[];
  refundedAmount: number;
  notes: string;
  createdAt: Date;
  createdBy: string;
}

/**
 * Optional customer billing identity. Only billing fields belong here;
 * unrelated personal, medical or other Saathi app data is never copied.
 */
export interface CustomerIdentityDoc {
  _id: string;
  displayName: string;
  businessName: string;
  phone: string;
  email: string;
  address: string;
  pan: string;
  shareBilling: boolean;
  sharePan: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type OrderStatus =
  | "draft"
  | "quoted"
  | "confirmed"
  | "in_progress"
  | "ready"
  | "partially_fulfilled"
  | "fulfilled"
  | "closed"
  | "cancelled";

export interface OrderDoc {
  _id: string;
  businessId: string;
  orderNumber: string;
  /** Where the order came from. */
  channel?: "counter" | "online" | "service" | "repair";
  customerId: string | null;
  customerName: string;
  status: OrderStatus;
  lines: DocumentLine[];
  subtotal: number;
  taxAmount: number;
  total: number;
  advancePaid: number;
  dueDate: Date | null;
  notes: string;
  invoiceId: string | null;
  /** Set when an order is cancelled: the refund really moved money. */
  cancelledAt?: Date | null;
  refundPaymentId?: string | null;
  /** Quotation fields. A quotation never reduces stock or posts revenue. */
  quotationNumber?: string;
  quotationStatus?: "draft" | "sent" | "approved" | "rejected" | "converted";
  validUntil?: Date | null;
  paymentTerms?: string;
  expectedDeliveryAt?: Date | null;
  specifications?: string;
  /** Set while this order holds stock reservations. */
  stockReservedAt?: Date | null;
  /** Short-lived claim preventing two concurrent fulfillments of one order. */
  fulfillmentLockAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";

export interface AccountDoc {
  _id: string;
  businessId: string;
  code: string;
  name: string;
  type: AccountType;
  createdAt: Date;
}

export interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
}

export interface JournalDoc {
  _id: string;
  businessId: string;
  date: Date;
  memo: string;
  sourceType: "sale" | "purchase" | "payment" | "order" | "opening" | "expense" | "production";
  sourceId: string;
  lines: JournalLine[];
  createdAt: Date;
}

export interface SequenceDoc {
  _id: string;
  businessId: string;
  key: string;
  value: number;
  updatedAt: Date;
}

export type ServiceInterval =
  | "daily"
  | "weekly"
  | "monthly"
  | "quarterly"
  | "four_monthly"
  | "half_yearly"
  | "yearly"
  | "custom";

export interface ServiceContractDoc {
  _id: string;
  businessId: string;
  customerId: string | null;
  customerName: string;
  title: string;
  amount: number;
  taxRate: number;
  interval: ServiceInterval;
  /** Used when interval is "custom". */
  customIntervalDays?: number | null;
  startDate: Date;
  endDate: Date | null;
  billingDay: number;
  dueDays: number;
  renewalNote?: string;
  status: "active" | "paused" | "ended";
  nextBillingAt: Date;
  lastBilledAt: Date | null;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BillingOccurrenceDoc {
  _id: string;
  businessId: string;
  contractId: string;
  periodStart: Date;
  periodEnd: Date;
  amount: number;
  taxAmount: number;
  total: number;
  status: "pending" | "invoiced" | "skipped";
  saleId: string | null;
  /** Payment deadline derived from the contract's due days. */
  dueAt?: Date | null;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Production / manufacturing
// ---------------------------------------------------------------------------

export interface BomComponent {
  productId: string;
  name: string;
  qty: number;
  unit: string;
  unitCost: number;
}

export interface BillOfMaterialsDoc {
  _id: string;
  businessId: string;
  productId: string;
  productName: string;
  /** Finished units produced by one run of this BOM. */
  outputQty: number;
  components: BomComponent[];
  labourCost: number;
  overheadCost: number;
  notes: string;
  status: "active" | "archived";
  createdAt: Date;
  updatedAt: Date;
}

export type WorkOrderStatus =
  | "planned"
  | "in_progress"
  | "quality_check"
  | "completed"
  | "cancelled";

export interface WorkOrderMaterial {
  productId: string;
  name: string;
  qtyPlanned: number;
  qtyUsed: number;
  unitCost: number;
  cost: number;
}

export interface WorkOrderStage {
  name: string;
  status: "pending" | "done";
  at: Date | null;
  note: string;
}

export interface WorkOrderDoc {
  _id: string;
  businessId: string;
  workOrderNumber: string;
  /** Optional customer order this production supports. */
  orderId: string | null;
  orderNumber: string;
  bomId: string;
  productId: string;
  productName: string;
  qtyPlanned: number;
  qtyProduced: number;
  status: WorkOrderStatus;
  assignedTo: string;
  materials: WorkOrderMaterial[];
  labourCost: number;
  overheadCost: number;
  wastageQty: number;
  wastageValue: number;
  materialCost: number;
  totalCost: number;
  /** totalCost / qtyProduced, in paisa. */
  unitCost: number;
  stages: WorkOrderStage[];
  qualityResult: "pending" | "passed" | "failed";
  qualityNote: string;
  notes: string;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

// ---------------------------------------------------------------------------
// Repair & maintenance
// ---------------------------------------------------------------------------

export type RepairStatus =
  | "received"
  | "diagnosing"
  | "awaiting_approval"
  | "approved"
  | "in_progress"
  | "ready"
  | "delivered"
  | "cancelled";

export interface RepairPart {
  lineId: string;
  productId: string;
  name: string;
  qty: number;
  unitCost: number;
  chargedAmount: number;
}

export interface RepairJobDoc {
  _id: string;
  businessId: string;
  jobNumber: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  itemName: string;
  serialNumber: string;
  reportedProblem: string;
  conditionNotes: string;
  /** References to photos kept outside the app (URLs or filenames). */
  photoReferences: string;
  estimatedCharges: number;
  assignedTechnician: string;
  expectedCompletionAt: Date | null;
  status: RepairStatus;
  approval: {
    approvedBy: string;
    at: Date | null;
    note: string;
  };
  parts: RepairPart[];
  partsCost: number;
  partsCharged: number;
  labourCharge: number;
  taxRate: number;
  invoiceId: string | null;
  warrantyUntil: Date | null;
  notes: string;
  deliveredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

// ---------------------------------------------------------------------------
// Projects & installment billing
// ---------------------------------------------------------------------------

export type ProjectStatus =
  | "planning"
  | "active"
  | "on_hold"
  | "completed"
  | "cancelled";

export interface ProjectMilestone {
  milestoneId: string;
  name: string;
  amount: number;
  dueDate: Date | null;
  status: "pending" | "approved" | "invoiced";
  approvedAt: Date | null;
  approvedBy: string;
  invoiceId: string | null;
  note: string;
}

export interface ProjectExpense {
  expenseId: string;
  at: Date;
  description: string;
  amount: number;
  method: "cash" | "bank" | "qr" | "wallet" | "fonepay";
  recordedBy: string;
}

export interface ProjectDoc {
  _id: string;
  businessId: string;
  projectNumber: string;
  name: string;
  customerId: string | null;
  customerName: string;
  contractValue: number;
  budget: number;
  startDate: Date | null;
  endDate: Date | null;
  status: ProjectStatus;
  /** Owner-entered completion percentage, 0-100. */
  progress: number;
  deliverables: string;
  assignedStaff: string;
  milestones: ProjectMilestone[];
  expenses: ProjectExpense[];
  invoicedAmount: number;
  expenseTotal: number;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

// ---------------------------------------------------------------------------
// Rentals & reservations
// ---------------------------------------------------------------------------

export type RentalStatus = "reserved" | "out" | "returned" | "late" | "cancelled";

export interface RentalDoc {
  _id: string;
  businessId: string;
  rentalNumber: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  productId: string | null;
  itemName: string;
  qty: number;
  startDate: Date;
  endDate: Date;
  returnedAt: Date | null;
  /** Agreed rent for the period, in paisa. */
  rateAmount: number;
  /** Refundable security deposit, kept apart from revenue. */
  deposit: number;
  status: RentalStatus;
  conditionOut: string;
  conditionIn: string;
  extensionDays: number;
  extraCharge: number;
  lateFee: number;
  damageCharge: number;
  depositRefunded: number;
  depositForfeited: number;
  invoiceId: string | null;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

// ---------------------------------------------------------------------------
// Income & expense management
// ---------------------------------------------------------------------------

export type ExpenseStatus = "pending_approval" | "approved" | "rejected" | "posted";

export interface ExpenseDoc {
  _id: string;
  businessId: string;
  branchId: string | null;
  category: string;
  description: string;
  amount: number;
  method: "cash" | "bank" | "qr" | "wallet" | "fonepay";
  date: Date;
  projectId: string | null;
  orderId: string | null;
  /** Filename, URL or note for the uploaded receipt. */
  receiptReference: string;
  status: ExpenseStatus;
  approvedBy: string;
  approvedAt: Date | null;
  rejectionReason: string;
  recurringTemplateId: string | null;
  paymentId: string | null;
  createdAt: Date;
  createdBy: string;
}

export type RecurringExpenseFrequency =
  | "weekly"
  | "monthly"
  | "quarterly"
  | "yearly";

export interface RecurringExpenseDoc {
  _id: string;
  businessId: string;
  branchId: string | null;
  category: string;
  description: string;
  amount: number;
  method: "cash" | "bank" | "qr" | "wallet" | "fonepay";
  frequency: RecurringExpenseFrequency;
  nextDueAt: Date;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

// ---------------------------------------------------------------------------
// Cash, bank and wallet accounts
// ---------------------------------------------------------------------------

export type FinancialAccountType = "cash" | "bank" | "wallet";

/**
 * A real-world register/account. Several accounts can share one chart code
 * (e.g. two bank accounts both under 1010); the sub-account balance is what
 * the owner reconciles.
 */
export interface FinancialAccountDoc {
  _id: string;
  businessId: string;
  name: string;
  type: FinancialAccountType;
  /** Chart account this rolls up to: 1000, 1010 or 1020. */
  chartCode: string;
  branchId: string | null;
  bankName: string;
  accountNumber: string;
  walletProvider: string;
  openingBalance: number;
  balance: number;
  status: "active" | "archived";
  createdAt: Date;
  updatedAt: Date;
}

export interface BankReconciliationDoc {
  _id: string;
  businessId: string;
  accountId: string;
  accountName: string;
  statementDate: Date;
  statementBalance: number;
  bookBalance: number;
  difference: number;
  note: string;
  reconciledAt: Date | null;
  reconciledBy: string | null;
  createdAt: Date;
  createdBy: string;
}

// ---------------------------------------------------------------------------
// Assets and liabilities
// ---------------------------------------------------------------------------

export interface AssetMaintenance {
  at: Date;
  description: string;
  cost: number;
  recordedBy: string;
}

export interface FixedAssetDoc {
  _id: string;
  businessId: string;
  name: string;
  category: string;
  purchaseDate: Date;
  cost: number;
  salvageValue: number;
  usefulLifeMonths: number;
  branchId: string | null;
  accumulatedDepreciation: number;
  bookValue: number;
  monthsDepreciated: number;
  lastDepreciatedAt: Date | null;
  status: "active" | "disposed";
  maintenance: AssetMaintenance[];
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface LoanInstallment {
  installmentId: string;
  dueDate: Date;
  principal: number;
  interest: number;
  total: number;
  status: "pending" | "paid";
  paidAt: Date | null;
  paymentId: string | null;
}

export interface LoanDoc {
  _id: string;
  businessId: string;
  lender: string;
  reference: string;
  principal: number;
  interestRate: number;
  startDate: Date;
  tenureMonths: number;
  emiAmount: number;
  outstandingPrincipal: number;
  status: "active" | "closed";
  installments: LoanInstallment[];
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * A versioned tax rule. Rates are never hard-coded into reports: the rule that
 * was effective on a transaction date is what applies to it.
 */
export interface TaxRuleDoc {
  _id: string;
  businessId: string;
  code: string;
  name: string;
  kind: "vat" | "tds" | "threshold";
  /** Percentage, e.g. 13 for VAT or 1.5 for TDS. */
  rate: number;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  /** Official source or citation the accountant checked. */
  source: string;
  notes: string;
  verified: boolean;
  createdAt: Date;
  createdBy: string;
}

/** A filing, renewal or tax-payment reminder the business tracks. */
export interface ComplianceEventDoc {
  _id: string;
  businessId: string;
  title: string;
  category: "vat" | "renewal" | "tax_payment" | "other";
  dueDate: Date;
  notes: string;
  status: "open" | "done";
  completedAt: Date | null;
  createdAt: Date;
  createdBy: string;
}

/**
 * A report actually filed with IRD. Preparation happens in Saathi; this record
 * keeps official submission and acceptance separate from it.
 */
export interface ComplianceSubmissionDoc {
  _id: string;
  businessId: string;
  reportType: "bikri_bivaran" | "kharid_bivaran" | "vat_return" | "other";
  periodFrom: Date;
  periodTo: Date;
  status: "submitted" | "accepted" | "rejected";
  reference: string;
  note: string;
  createdAt: Date;
  createdBy: string;
}

// ---------------------------------------------------------------------------
// Staff & payroll
// ---------------------------------------------------------------------------

export type EmploymentType = "full_time" | "part_time" | "contract" | "daily";

export interface EmployeeDoc {
  _id: string;
  businessId: string;
  /** Optional login account for this employee. */
  userId: string | null;
  name: string;
  phone: string;
  email: string;
  pan: string;
  ssfNumber: string;
  designation: string;
  department: string;
  branchId: string | null;
  employmentType: EmploymentType;
  joinedAt: Date;
  leftAt: Date | null;
  baseSalary: number;
  allowances: number;
  overtimeRate: number;
  bankName: string;
  bankAccount: string;
  status: "active" | "inactive";
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

export type AttendanceStatus = "present" | "absent" | "half_day" | "leave" | "holiday";

export interface AttendanceDoc {
  _id: string;
  businessId: string;
  employeeId: string;
  date: Date;
  status: AttendanceStatus;
  overtimeHours: number;
  note: string;
  createdAt: Date;
  createdBy: string;
}

export interface LeaveRequestDoc {
  _id: string;
  businessId: string;
  employeeId: string;
  fromDate: Date;
  toDate: Date;
  days: number;
  type: "paid" | "unpaid" | "sick" | "other";
  status: "pending" | "approved" | "rejected";
  reason: string;
  createdAt: Date;
  decidedAt: Date | null;
  decidedBy: string;
}

export interface SalaryAdvanceDoc {
  _id: string;
  businessId: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  date: Date;
  note: string;
  paymentId: string | null;
  settledInRunId: string | null;
  createdAt: Date;
  createdBy: string;
}

export interface PayrollLine {
  employeeId: string;
  employeeName: string;
  baseSalary: number;
  allowances: number;
  overtimeHours: number;
  overtimeAmount: number;
  bonus: number;
  gross: number;
  tds: number;
  ssfEmployee: number;
  ssfEmployer: number;
  advanceDeduction: number;
  otherDeduction: number;
  net: number;
  paidAmount: number;
  paymentId: string | null;
}

export interface PayrollRunDoc {
  _id: string;
  businessId: string;
  runNumber: string;
  /** YYYY-MM */
  period: string;
  branchId: string | null;
  status: "draft" | "approved" | "paid";
  lines: PayrollLine[];
  totalGross: number;
  totalTds: number;
  totalSsf: number;
  totalNet: number;
  approvedBy: string;
  approvedAt: Date | null;
  paidAt: Date | null;
  notes: string;
  createdAt: Date;
  createdBy: string;
}

export interface AccountingPeriodDoc {
  _id: string;
  businessId: string;
  label: string;
  fromDate: Date;
  toDate: Date;
  status: "open" | "closed";
  closedAt: Date | null;
  closedBy: string;
  reopenedAt: Date | null;
  reopenedBy: string;
  reopenReason: string;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Supplier & retailer network
// ---------------------------------------------------------------------------

export interface NetworkLinkDoc {
  _id: string;
  requestedByBusinessId: string;
  requestedByName: string;
  targetBusinessId: string;
  targetName: string;
  status: "requested" | "active" | "declined" | "revoked";
  note: string;
  requestedBy: string;
  createdAt: Date;
  respondedAt: Date | null;
  respondedBy: string;
}

export interface SharedInvoiceLine {
  name: string;
  sku: string;
  barcode: string;
  unit: string;
  qty: number;
  unitPrice: number;
  taxRate: number;
  discount: number;
  amount: number;
  taxAmount: number;
  total: number;
}

/**
 * An immutable snapshot of a finalized supplier invoice, shared with one linked
 * business. Only this invoice data crosses the tenant boundary.
 */
export interface SharedInvoiceDoc {
  _id: string;
  linkId: string;
  supplierBusinessId: string;
  supplierName: string;
  supplierPan: string;
  retailerBusinessId: string;
  saleId: string;
  saleNumber: string;
  reference: string;
  revision: number;
  invoiceDate: Date;
  lines: SharedInvoiceLine[];
  subtotal: number;
  taxAmount: number;
  total: number;
  status: "shared" | "accepted" | "disputed" | "rejected";
  retailerPurchaseId: string | null;
  disputeNote: string;
  createdAt: Date;
  createdBy: string;
  respondedAt: Date | null;
  respondedBy: string;
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export type NotificationType =
  | "overdue_payment"
  | "service_billing"
  | "low_stock"
  | "upcoming_delivery"
  | "supplier_discrepancy"
  | "compliance_deadline";

export interface NotificationDoc {
  _id: string;
  businessId: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  severity: "info" | "warning" | "critical";
  /** Stable key so the same event never creates a second notification. */
  dedupeKey: string;
  status: "unread" | "read" | "dismissed";
  createdAt: Date;
}

export interface NotificationOutboxDoc {
  _id: string;
  businessId: string;
  notificationId: string;
  channel: "email" | "sms" | "push";
  destination: string;
  title: string;
  body: string;
  status: "pending" | "sent" | "failed" | "skipped";
  attempts: number;
  nextAttemptAt: Date;
  lastError: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationPrefs {
  email: boolean;
  sms: boolean;
  push: boolean;
}

// ---------------------------------------------------------------------------
// Public business website
// ---------------------------------------------------------------------------

export interface WebsiteSections {
  catalogue: boolean;
  services: boolean;
  contact: boolean;
  inquiry: boolean;
  orders: boolean;
}

export interface BusinessWebsiteDoc {
  _id: string;
  businessId: string;
  /** Subdomain/link code, also used as /store/[slug]. */
  slug: string;
  enabled: boolean;
  headline: string;
  about: string;
  contactPhone: string;
  contactEmail: string;
  address: string;
  /** Hex colour used for the storefront header. */
  themeColor: string;
  sections: WebsiteSections;
  customDomain: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface WebsiteInquiryDoc {
  _id: string;
  businessId: string;
  name: string;
  phone: string;
  email: string;
  message: string;
  kind: "inquiry" | "quote";
  status: "new" | "handled";
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Document management
// ---------------------------------------------------------------------------

export type DocumentCategory =
  | "registration"
  | "tax"
  | "purchase_invoice"
  | "sales_invoice"
  | "supplier_agreement"
  | "service_contract"
  | "project"
  | "employee"
  | "stock_evidence"
  | "other";

export type DocumentScanStatus = "pending" | "clean" | "infected" | "unavailable";

export interface DocumentVersion {
  version: number;
  storageKey: string;
  fileName: string;
  contentType: string;
  size: number;
  /** SHA-256 of the uploaded bytes, kept for integrity. */
  checksum: string;
  uploadedAt: Date;
  uploadedBy: string;
  scanStatus: DocumentScanStatus;
  scanNote: string;
}

export interface DocumentAuditEntry {
  at: Date;
  actorUserId: string;
  action:
    | "uploaded"
    | "version_added"
    | "downloaded"
    | "linked"
    | "archived"
    | "restored";
  note: string;
}

/**
 * A private document register. Files live in S3-compatible storage; this
 * record holds the versions, links, visibility and audit history.
 */
export interface DocumentDoc {
  _id: string;
  businessId: string;
  title: string;
  category: DocumentCategory;
  /** What this document belongs to, e.g. "purchase" + a purchase id. */
  entityType: string;
  entityId: string;
  visibility: "members" | "financials" | "settings";
  versions: DocumentVersion[];
  audit: DocumentAuditEntry[];
  archived: boolean;
  createdAt: Date;
  createdBy: string;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------
// Platform administration
// ---------------------------------------------------------------------------

export interface AnnouncementDoc {
  _id: string;
  title: string;
  body: string;
  level: "info" | "warning" | "critical";
  active: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  createdAt: Date;
  createdBy: string;
}

export interface SupportRequestDoc {
  _id: string;
  businessId: string;
  businessName: string;
  subject: string;
  message: string;
  category: "billing" | "technical" | "accounting" | "access" | "other";
  priority: "low" | "normal" | "high";
  status: "open" | "in_progress" | "resolved";
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  response: string;
  respondedBy: string;
  respondedAt: Date | null;
}

/** One platform-wide configuration document. */
export interface PlatformSettingsDoc {
  _id: string;
  maintenanceMode: boolean;
  announcementBanner: string;
  integrations: {
    fonepay: boolean;
    irdCbms: boolean;
    email: boolean;
    sms: boolean;
    push: boolean;
    s3: boolean;
  };
  supportEmail: string;
  updatedAt: Date;
  updatedBy: string;
}

/** Fixed-window counter for login and public-form rate limits. */
export interface RateLimitDoc {
  _id: string;
  count: number;
  expiresAt: Date;
}

// ---------------------------------------------------------------------------
// Employment & job opportunities
// ---------------------------------------------------------------------------

export type JobCategory =
  | "employee"
  | "electrician"
  | "plumber"
  | "carpenter"
  | "cleaner"
  | "technician"
  | "driver"
  | "security"
  | "other";

/**
 * A public vacancy. It deliberately holds no payroll or internal business data;
 * that stays in EmployeeDoc and the business records.
 */
export interface JobPostDoc {
  _id: string;
  businessId: string;
  businessName: string;
  vacancyNumber: string;
  title: string;
  category: JobCategory;
  description: string;
  employmentType: "full_time" | "part_time" | "contract" | "daily" | "temporary";
  location: string;
  openings: number;
  salaryMin: number;
  salaryMax: number;
  showSalary: boolean;
  contactPhone: string;
  contactEmail: string;
  status: "open" | "closed";
  publishedAt: Date;
  closesAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

export interface JobApplicantDoc {
  _id: string;
  businessId: string;
  jobPostId: string;
  jobTitle: string;
  name: string;
  phone: string;
  email: string;
  message: string;
  experience: string;
  status: "new" | "shortlisted" | "hired" | "rejected";
  appliedAt: Date;
  decidedAt: Date | null;
  decidedBy: string;
  /** Internal employee profile created after hiring. */
  employeeId: string | null;
}
