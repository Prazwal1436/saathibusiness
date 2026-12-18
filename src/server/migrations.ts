import "server-only";

import type { Db } from "mongodb";
import { getDb } from "@/lib/db";

interface Migration {
  id: string;
  description: string;
  up: (db: Db) => Promise<number>;
}

/**
 * Version-controlled, idempotent migrations. Each runs once and is recorded in
 * schema_migrations. Add new entries; never edit an applied one.
 */
const MIGRATIONS: Migration[] = [
  {
    id: "2026-12-17-products-kind",
    description: "Default catalogue kind and stock tracking flags",
    up: async (db) => {
      const result = await db
        .collection("products")
        .updateMany(
          { kind: { $exists: false } },
          { $set: { kind: "product", trackStock: true } },
        );
      return result.modifiedCount;
    },
  },
  {
    id: "2026-12-17-purchases-register-meta",
    description: "Backfill purchase register and TDS fields",
    up: async (db) => {
      const result = await db.collection("purchases").updateMany(
        { goodsType: { $exists: false } },
        {
          $set: {
            goodsType: "domestic",
            inputVatEligible: true,
            exemptAmount: 0,
            tdsAmount: 0,
            tdsRate: 0,
            tdsSection: "",
            tdsPostedAt: null,
          },
        },
      );
      return result.modifiedCount;
    },
  },
  {
    id: "2026-12-17-sales-register-meta",
    description: "Backfill invoice type and exempt/zero-rated splits",
    up: async (db) => {
      const result = await db.collection("sales").updateMany(
        { invoiceType: { $exists: false } },
        { $set: { invoiceType: "pan_bill", exemptAmount: 0, zeroRatedAmount: 0 } },
      );
      return result.modifiedCount;
    },
  },
  {
    id: "2026-12-17-payments-allocation-meta",
    description: "Backfill payment allocation and reconciliation fields",
    up: async (db) => {
      const result = await db.collection("payments").updateMany(
        { unallocatedAmount: { $exists: false } },
        {
          $set: {
            unallocatedAmount: 0,
            allocations: [],
            reconciledAt: null,
            reconciledBy: null,
            reconciliationNote: "",
          },
        },
      );
      return result.modifiedCount;
    },
  },
];

interface MigrationRecord {
  _id: string;
  description: string;
  appliedAt: Date;
  changed: number;
}

export interface MigrationStatus {
  id: string;
  description: string;
  appliedAt: Date | null;
}

export async function listMigrations(): Promise<MigrationStatus[]> {
  const db = await getDb();
  const records = await db
    .collection<MigrationRecord>("schema_migrations")
    .find()
    .toArray();
  const byId = new Map(records.map((record) => [String(record._id), record]));
  return MIGRATIONS.map((migration) => ({
    id: migration.id,
    description: migration.description,
    appliedAt: (byId.get(migration.id)?.appliedAt as Date | undefined) ?? null,
  }));
}

export interface MigrationResult extends MigrationStatus {
  status: "applied" | "skipped" | "failed";
  changed: number;
  error?: string;
}

/** Runs pending migrations. Safe to run concurrently: the _id record wins. */
export async function runMigrations(): Promise<MigrationResult[]> {
  const db = await getDb();
  const collection = db.collection<MigrationRecord>("schema_migrations");
  const records = await collection.find().toArray();
  const done = new Set(records.map((record) => String(record._id)));
  const results: MigrationResult[] = [];

  for (const migration of MIGRATIONS) {
    if (done.has(migration.id)) {
      results.push({
        id: migration.id,
        description: migration.description,
        appliedAt:
          (records.find((record) => String(record._id) === migration.id)
            ?.appliedAt as Date | undefined) ?? null,
        status: "skipped",
        changed: 0,
      });
      continue;
    }

    try {
      const changed = await migration.up(db);
      const appliedAt = new Date();
      await collection.insertOne({
        _id: migration.id,
        description: migration.description,
        appliedAt,
        changed,
      });
      results.push({
        id: migration.id,
        description: migration.description,
        appliedAt,
        status: "applied",
        changed,
      });
    } catch (error) {
      results.push({
        id: migration.id,
        description: migration.description,
        appliedAt: null,
        status: "failed",
        changed: 0,
        error: error instanceof Error ? error.message : "Migration failed.",
      });
    }
  }

  return results;
}
