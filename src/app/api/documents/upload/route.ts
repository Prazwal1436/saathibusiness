import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { collections, newId } from "@/lib/collections";
import { effectivePermissions } from "@/lib/permissions";
import type {
  DocumentCategory,
  DocumentDoc,
  DocumentVersion,
} from "@/lib/types";
import { getSessionUser } from "@/server/session";
import { isStorageConfigured, putDocumentObject } from "@/server/storage";
import { limitMessage, requestKey } from "@/server/rate-limit";

const MAX_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/csv",
  "text/plain",
]);

const CATEGORIES: DocumentCategory[] = [
  "registration",
  "tax",
  "purchase_invoice",
  "sales_invoice",
  "supplier_agreement",
  "service_contract",
  "project",
  "employee",
  "stock_evidence",
  "other",
];

/**
 * Multipart upload into private S3-compatible storage. The browser form posts
 * here (not a server action) so file size is not bound by action limits.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url), 303);
  }

  const form = await request.formData();
  const businessId = String(form.get("businessId") ?? "");

  const limited = await limitMessage([
    { key: await requestKey("document-upload"), limit: 20, windowSeconds: 3600 },
  ]);
  if (limited) {
    return NextResponse.json({ error: limited }, { status: 429 });
  }

  const { documents, memberships } = await collections();
  const membership = await memberships.findOne({
    userId: user._id,
    businessId,
  });
  if (!membership) {
    return NextResponse.json({ error: "No access to this business." }, { status: 403 });
  }
  const permissions = effectivePermissions(membership);
  if (!permissions.includes("settings") && !permissions.includes("financials")) {
    return NextResponse.json(
      { error: "You do not have permission to manage documents." },
      { status: 403 },
    );
  }

  if (!isStorageConfigured()) {
    return NextResponse.json(
      { error: "Document storage is not configured. Set the S3_* environment variables." },
      { status: 503 },
    );
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  }
  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: "The file is larger than 10 MB." }, { status: 400 });
  }
  const contentType = file.type || "application/octet-stream";
  if (!ALLOWED_TYPES.has(contentType)) {
    return NextResponse.json(
      { error: "Allowed files: PDF, PNG, JPEG, WebP, CSV and plain text." },
      { status: 400 },
    );
  }

  const title = String(form.get("title") ?? "").trim().slice(0, 120) || file.name;
  const categoryRaw = String(form.get("category") ?? "other");
  const category = CATEGORIES.includes(categoryRaw as DocumentCategory)
    ? (categoryRaw as DocumentCategory)
    : "other";
  const entityType = String(form.get("entityType") ?? "").trim().slice(0, 40);
  const entityId = String(form.get("entityId") ?? "").trim().slice(0, 80);
  const visibilityRaw = String(form.get("visibility") ?? "members");
  const visibility =
    visibilityRaw === "financials"
      ? "financials"
      : visibilityRaw === "settings"
        ? "settings"
        : "members";
  const existingId = String(form.get("documentId") ?? "");

  const buffer = Buffer.from(await file.arrayBuffer());
  const checksum = createHash("sha256").update(buffer).digest("hex");

  const existing = existingId
    ? await documents.findOne({ _id: existingId, businessId })
    : null;
  if (existingId && !existing) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  const documentId = existing?._id ?? (await newId());
  const versionNumber = (existing?.versions.length ?? 0) + 1;
  const safeName =
    file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "document";
  const storageKey = `${businessId}/${documentId}/${versionNumber}-${safeName}`;

  try {
    await putDocumentObject(storageKey, buffer, contentType);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Storage failed." },
      { status: 502 },
    );
  }

  const scannerConfigured = Boolean(process.env.MALWARE_SCANNER_URL);
  const version: DocumentVersion = {
    version: versionNumber,
    storageKey,
    fileName: safeName,
    contentType,
    size: file.size,
    checksum,
    uploadedAt: new Date(),
    uploadedBy: user._id,
    scanStatus: scannerConfigured ? "pending" : "unavailable",
    scanNote: scannerConfigured
      ? "Waiting for the malware scanner."
      : "No malware scanner is configured; the file is flagged as unscanned.",
  };

  const now = new Date();
  if (existing) {
    await documents.updateOne(
      { _id: existing._id, businessId },
      {
        $push: {
          versions: version,
          audit: {
            at: now,
            actorUserId: user._id,
            action: "version_added",
            note: `v${versionNumber} ${safeName}`,
          },
        },
        $set: { title, category, entityType, entityId, visibility, updatedAt: now },
      },
    );
  } else {
    const doc: DocumentDoc = {
      _id: documentId,
      businessId,
      title,
      category,
      entityType,
      entityId,
      visibility,
      versions: [version],
      audit: [
        {
          at: now,
          actorUserId: user._id,
          action: "uploaded",
          note: `v1 ${safeName}`,
        },
      ],
      archived: false,
      createdAt: now,
      createdBy: user._id,
      updatedAt: now,
    };
    await documents.insertOne(doc);
  }

  return NextResponse.redirect(
    new URL(`/business/${businessId}/documents`, request.url),
    303,
  );
}
