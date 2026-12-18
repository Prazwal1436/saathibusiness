import "server-only";

import type { ClientSession } from "mongodb";
import { collections, newId } from "@/lib/collections";
import { slugify } from "@/lib/format";
import type { BranchDoc } from "@/lib/types";

export const MAIN_BRANCH_CODE = "MAIN";

/**
 * Every business has exactly one main branch. Idempotent, so it is safe to
 * call on provisioning and from any later page that expects a branch.
 */
export async function ensureMainBranch(
  businessId: string,
  options: { session?: ClientSession; now?: Date; name?: string } = {},
): Promise<BranchDoc> {
  const { branches } = await collections();
  const now = options.now ?? new Date();

  try {
    await branches.updateOne(
      { businessId, isMain: true },
      {
        $setOnInsert: {
          _id: await newId(),
          businessId,
          name: options.name ?? "Main branch",
          code: MAIN_BRANCH_CODE,
          kind: "branch",
          address: "",
          phone: "",
          isMain: true,
          status: "active",
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true, session: options.session },
    );
  } catch (error) {
    // Two first visits can race the unique main-branch index. The winner's
    // document is all we need. Inside a transaction the whole unit would be
    // aborted, so the error must surface there.
    if (options.session || !isDuplicateKeyError(error)) throw error;
  }

  const branch = await branches.findOne(
    { businessId, isMain: true },
    { session: options.session },
  );
  if (!branch) throw new Error("Could not create the main branch.");
  return branch;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

export async function listBranches(businessId: string): Promise<BranchDoc[]> {
  const { branches } = await collections();
  return branches
    .find({ businessId })
    .sort({ isMain: -1, name: 1 })
    .toArray();
}

/** Generates a short, unique branch code such as BTM or KTM-2. */
export async function uniqueBranchCode(
  businessId: string,
  base: string,
): Promise<string> {
  const { branches } = await collections();
  const root = (slugify(base) || "br").replace(/-/g, "").slice(0, 6).toUpperCase();
  let candidate = root;
  let counter = 2;
  while (await branches.findOne({ businessId, code: candidate })) {
    candidate = `${root}-${counter}`.slice(0, 8);
    counter += 1;
  }
  return candidate;
}
