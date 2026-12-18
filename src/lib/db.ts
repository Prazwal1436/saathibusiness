import { MongoClient, type ClientSession, type Db } from "mongodb";
import { readEnv, requireEnv } from "./env";

const globalForMongo = globalThis as unknown as {
  _mongoClientPromise?: Promise<MongoClient>;
  _mongoIndexPromise?: Promise<void>;
};

/**
 * One pooled client per process. The URI must point at a replica set (or
 * mongos) for multi-document transactions to work.
 */
export async function getMongoClient(): Promise<MongoClient> {
  const uri = requireEnv("MONGODB_URI");

  if (!globalForMongo._mongoClientPromise) {
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 8_000,
      maxPoolSize: 10,
    });
    globalForMongo._mongoClientPromise = client.connect();
  }

  return globalForMongo._mongoClientPromise;
}

export async function getDb(): Promise<Db> {
  const client = await getMongoClient();
  const db = client.db(readEnv("MONGODB_DB") ?? "saathi_business");

  if (!globalForMongo._mongoIndexPromise) {
    globalForMongo._mongoIndexPromise = ensureIndexes(db);
  }
  await globalForMongo._mongoIndexPromise;

  return db;
}

/**
 * Runs `fn` inside one MongoDB transaction. Either every write commits or none
 * does. MongoDB must be a replica set; a standalone server produces a clear
 * error instead of half-applied documents.
 */
export async function withTransaction<T>(
  fn: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const client = await getMongoClient();
  const session = client.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result as T;
  } catch (error) {
    if (isTransactionUnsupported(error)) {
      throw new Error(
        "This operation needs MongoDB transactions. Run MongoDB as a replica set (for example mongodb://127.0.0.1:27017/?replicaSet=rs0) instead of a standalone server.",
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

function isTransactionUnsupported(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = (error as { code?: unknown }).code;
  if (code === 20) return true;
  const message = (error as { message?: unknown }).message;
  return (
    typeof message === "string" &&
    /transaction numbers are only allowed on a replica set member or mongos/i.test(
      message,
    )
  );
}


async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection("users").createIndex({ email: 1 }, { unique: true }),
    db.collection("memberships").createIndex(
      { userId: 1, businessId: 1 },
      { unique: true },
    ),
    db.collection("memberships").createIndex({ businessId: 1 }),
    db.collection("sessions").createIndex({ tokenHash: 1 }, { unique: true }),
    db.collection("sessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection("sessions").createIndex({ userId: 1 }),
    db.collection("cashier_shifts").createIndex({ businessId: 1, openedAt: -1 }),
    db.collection("cashier_shifts").createIndex(
      { businessId: 1, cashierUserId: 1, status: 1 },
    ),
    db.collection("payment_intents").createIndex({ reference: 1 }, { unique: true }),
    db.collection("payment_intents").createIndex({ businessId: 1, status: 1 }),
    db.collection("payment_intents").createIndex({ businessId: 1, saleId: 1 }),
    db.collection("customer_identities").createIndex({ phone: 1 }),
    db.collection("plans").createIndex({ code: 1 }, { unique: true }),
    db.collection("subscriptions").createIndex({ businessId: 1 }, { unique: true }),
    db.collection("businesses").createIndex({ slug: 1 }, { unique: true }),
    db.collection("branches").createIndex(
      { businessId: 1, code: 1 },
      { unique: true },
    ),
    db.collection("branches").createIndex(
      { businessId: 1, isMain: 1 },
      { unique: true, partialFilterExpression: { isMain: true } },
    ),
    db.collection("branches").createIndex({ businessId: 1, status: 1 }),
    db.collection("business_requests").createIndex({ userId: 1, createdAt: -1 }),
    db.collection("business_requests").createIndex({ status: 1, createdAt: -1 }),
    db.collection("audit_events").createIndex({ createdAt: -1 }),
    db.collection("audit_events").createIndex({ targetType: 1, targetId: 1 }),
    db.collection("products").createIndex({ businessId: 1, name: 1 }),
    db.collection("products").createIndex({ businessId: 1, sku: 1 }),
    db.collection("parties").createIndex({ businessId: 1, name: 1 }),
    db.collection("stock_movements").createIndex({ businessId: 1, productId: 1, createdAt: -1 }),
    db.collection("stock_movements").createIndex({ businessId: 1, branchId: 1, createdAt: -1 }),
    db.collection("stock_balances").createIndex(
      { businessId: 1, branchId: 1, productId: 1 },
      { unique: true },
    ),
    db.collection("stock_balances").createIndex({ businessId: 1, productId: 1 }),
    db.collection("opening_stock").createIndex({ businessId: 1, createdAt: -1 }),
    db.collection("opening_stock").createIndex({ businessId: 1, verificationStatus: 1 }),
    db.collection("opening_stock").createIndex({ businessId: 1, documentationStatus: 1 }),
    db.collection("opening_balances").createIndex({ businessId: 1, createdAt: -1 }),
    db.collection("missing_bill_cases").createIndex({ businessId: 1, createdAt: -1 }),
    db.collection("missing_bill_cases").createIndex({ businessId: 1, status: 1 }),
    db.collection("purchases").createIndex({ businessId: 1, date: -1 }),
    db.collection("sales").createIndex({ businessId: 1, date: -1 }),
    db.collection("sales").createIndex(
      { businessId: 1, invoiceNumber: 1 },
      { unique: true },
    ),
    db.collection("payments").createIndex({ businessId: 1, date: -1 }),
    db.collection("payments").createIndex(
      { businessId: 1, number: 1 },
      { unique: true, partialFilterExpression: { number: { $type: "string" } } },
    ),
    db.collection("payments").createIndex({ businessId: 1, reconciledAt: 1 }),
    db.collection("orders").createIndex({ businessId: 1, createdAt: -1 }),
    db.collection("orders").createIndex({ businessId: 1, status: 1 }),
    db.collection("orders").createIndex(
      { businessId: 1, orderNumber: 1 },
      { unique: true },
    ),
    db.collection("purchases").createIndex(
      { businessId: 1, supplierName: 1, invoiceNumber: 1 },
      { unique: true },
    ),
    db.collection("accounts").createIndex(
      { businessId: 1, code: 1 },
      { unique: true },
    ),
    db.collection("journals").createIndex({ businessId: 1, date: -1 }),
    db.collection("journals").createIndex({ businessId: 1, sourceType: 1, sourceId: 1 }),
    db.collection("service_contracts").createIndex({ businessId: 1, status: 1 }),
    db.collection("billing_occurrences").createIndex(
      { businessId: 1, contractId: 1, periodStart: 1 },
      { unique: true },
    ),
    db.collection("boms").createIndex({ businessId: 1, productId: 1, status: 1 }),
    db.collection("work_orders").createIndex({ businessId: 1, status: 1, createdAt: -1 }),
    db.collection("work_orders").createIndex({ businessId: 1, orderId: 1 }),
    db.collection("repair_jobs").createIndex({ businessId: 1, status: 1, createdAt: -1 }),
    db.collection("repair_jobs").createIndex(
      { businessId: 1, jobNumber: 1 },
      { unique: true },
    ),
    db.collection("projects").createIndex({ businessId: 1, status: 1, createdAt: -1 }),
    db.collection("projects").createIndex({ businessId: 1, customerId: 1 }),
    db.collection("rentals").createIndex({ businessId: 1, createdAt: -1 }),
    db.collection("rentals").createIndex({
      businessId: 1,
      productId: 1,
      startDate: 1,
      endDate: 1,
    }),
    db.collection("rentals").createIndex({ businessId: 1, status: 1 }),
    db.collection("expenses").createIndex({ businessId: 1, date: -1 }),
    db.collection("expenses").createIndex({ businessId: 1, status: 1 }),
    db.collection("recurring_expenses").createIndex({
      businessId: 1,
      active: 1,
      nextDueAt: 1,
    }),
    db.collection("financial_accounts").createIndex({ businessId: 1, status: 1 }),
    db.collection("bank_reconciliations").createIndex({
      businessId: 1,
      accountId: 1,
      statementDate: -1,
    }),
    db.collection("fixed_assets").createIndex({ businessId: 1, status: 1 }),
    db.collection("loans").createIndex({ businessId: 1, status: 1 }),
    db.collection("tax_rules").createIndex({
      businessId: 1,
      kind: 1,
      effectiveFrom: -1,
    }),
    db.collection("compliance_events").createIndex({
      businessId: 1,
      status: 1,
      dueDate: 1,
    }),
    db.collection("compliance_submissions").createIndex({
      businessId: 1,
      createdAt: -1,
    }),
    db.collection("employees").createIndex({ businessId: 1, status: 1 }),
    db.collection("employees").createIndex({ businessId: 1, branchId: 1 }),
    db.collection("attendance").createIndex(
      { businessId: 1, employeeId: 1, date: 1 },
      { unique: true },
    ),
    db.collection("leave_requests").createIndex({
      businessId: 1,
      status: 1,
      fromDate: 1,
    }),
    db.collection("salary_advances").createIndex({
      businessId: 1,
      employeeId: 1,
      date: -1,
    }),
    db.collection("payroll_runs").createIndex(
      { businessId: 1, period: 1 },
      { unique: true },
    ),
    db.collection("accounting_periods").createIndex({
      businessId: 1,
      status: 1,
      fromDate: 1,
    }),
    db.collection("network_links").createIndex({
      requestedByBusinessId: 1,
      targetBusinessId: 1,
    }),
    db.collection("network_links").createIndex({ targetBusinessId: 1, status: 1 }),
    db.collection("shared_invoices").createIndex(
      { linkId: 1, saleId: 1, revision: 1 },
      { unique: true },
    ),
    db.collection("shared_invoices").createIndex({
      retailerBusinessId: 1,
      status: 1,
      createdAt: -1,
    }),
    db.collection("shared_invoices").createIndex({
      supplierBusinessId: 1,
      createdAt: -1,
    }),
    db.collection("notifications").createIndex(
      { businessId: 1, dedupeKey: 1 },
      { unique: true },
    ),
    db.collection("notifications").createIndex({
      businessId: 1,
      status: 1,
      createdAt: -1,
    }),
    db.collection("notification_outbox").createIndex({
      businessId: 1,
      status: 1,
      nextAttemptAt: 1,
    }),
    db.collection("notification_outbox").createIndex(
      { notificationId: 1, channel: 1 },
      { unique: true },
    ),
    db.collection("business_websites").createIndex(
      { businessId: 1 },
      { unique: true },
    ),
    db.collection("business_websites").createIndex({ slug: 1 }, { unique: true }),
    db.collection("business_websites").createIndex(
      { customDomain: 1 },
      { unique: true, partialFilterExpression: { customDomain: { $type: "string" } } },
    ),
    db.collection("website_inquiries").createIndex({ businessId: 1, createdAt: -1 }),
    db.collection("website_inquiries").createIndex({ businessId: 1, status: 1 }),
    db.collection("documents").createIndex({ businessId: 1, category: 1, createdAt: -1 }),
    db.collection("documents").createIndex({
      businessId: 1,
      entityType: 1,
      entityId: 1,
    }),
    db.collection("announcements").createIndex({ active: 1, createdAt: -1 }),
    db.collection("support_requests").createIndex({
      businessId: 1,
      createdAt: -1,
    }),
    db.collection("support_requests").createIndex({ status: 1, createdAt: -1 }),
    db.collection("rate_limits").createIndex(
      { expiresAt: 1 },
      { expireAfterSeconds: 0 },
    ),
    db.collection("job_posts").createIndex({ businessId: 1, status: 1, createdAt: -1 }),
    db.collection("job_posts").createIndex({ status: 1, publishedAt: -1 }),
    db.collection("job_applicants").createIndex({ jobPostId: 1, appliedAt: -1 }),
    db.collection("job_applicants").createIndex({ businessId: 1, status: 1 }),
  ]);
}
