import { NextResponse } from "next/server";
import { collections } from "@/lib/collections";
import { effectivePermissions } from "@/lib/permissions";
import { getSessionUser } from "@/server/session";
import { getDocumentDownloadUrl, isStorageConfigured } from "@/server/storage";

/**
 * Signed, short-lived download. Access is re-checked from the membership, and
 * the download is appended to the document's audit history.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ documentId: string }> },
): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url), 303);
  }

  const { documentId } = await params;
  const { documents, memberships } = await collections();
  const doc = await documents.findOne({ _id: documentId });
  if (!doc) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  const membership = await memberships.findOne({
    userId: user._id,
    businessId: doc.businessId,
  });
  if (!membership) {
    return NextResponse.json({ error: "No access to this business." }, { status: 403 });
  }

  const permissions = effectivePermissions(membership);
  if (
    doc.visibility === "financials" &&
    !permissions.includes("financials") &&
    !permissions.includes("accounting")
  ) {
    return NextResponse.json({ error: "Financial documents only." }, { status: 403 });
  }
  if (doc.visibility === "settings" && !permissions.includes("settings")) {
    return NextResponse.json({ error: "Settings access required." }, { status: 403 });
  }

  const latest = doc.versions[doc.versions.length - 1];
  if (!latest) {
    return NextResponse.json({ error: "No file version." }, { status: 404 });
  }
  if (latest.scanStatus === "infected" || latest.scanStatus === "pending") {
    return NextResponse.json(
      {
        error:
          latest.scanStatus === "infected"
            ? "This file was flagged by the malware scanner and is blocked."
            : "This file is waiting for the malware scan.",
      },
      { status: 423 },
    );
  }
  if (!isStorageConfigured()) {
    return NextResponse.json({ error: "Storage is not configured." }, { status: 503 });
  }

  const url = await getDocumentDownloadUrl(latest.storageKey, latest.fileName);

  await documents.updateOne(
    { _id: doc._id, businessId: doc.businessId },
    {
      $push: {
        audit: {
          at: new Date(),
          actorUserId: user._id,
          action: "downloaded",
          note: `v${latest.version} ${latest.fileName}`,
        },
      },
    },
  );

  return NextResponse.redirect(url, 303);
}
