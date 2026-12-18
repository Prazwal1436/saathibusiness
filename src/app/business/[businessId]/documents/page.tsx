import { Suspense } from "react";
import Link from "next/link";
import { PageSkeleton } from "@/components/admin/Loading";
import {
  Badge,
  EmptyState,
  SectionCard,
  StatCard,
  type BadgeTone,
} from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDateTime } from "@/lib/format";
import type { DocumentCategory } from "@/lib/types";
import { hasBusinessPermission, requireBusinessAccess } from "@/server/auth";
import { isStorageConfigured } from "@/server/storage";

export default function DocumentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ category?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Documents params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const CATEGORIES: { key: string; label: string }[] = [
  { key: "registration", label: "Registration" },
  { key: "tax", label: "PAN / VAT" },
  { key: "purchase_invoice", label: "Purchase invoice" },
  { key: "sales_invoice", label: "Sales invoice" },
  { key: "supplier_agreement", label: "Supplier agreement" },
  { key: "service_contract", label: "Service contract" },
  { key: "project", label: "Project" },
  { key: "employee", label: "Employee" },
  { key: "stock_evidence", label: "Stock evidence" },
  { key: "other", label: "Other" },
];

const scanTone: Record<string, BadgeTone> = {
  clean: "brand",
  pending: "amber",
  infected: "red",
  unavailable: "neutral",
};

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function Documents({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ category?: string }>;
}) {
  const { businessId } = await params;
  const { category } = await searchParams;
  const { membership } = await requireBusinessAccess(businessId);
  const canManage =
    hasBusinessPermission(membership, "settings") ||
    hasBusinessPermission(membership, "financials");
  const storageReady = isStorageConfigured();

  const { documents } = await collections();
  const categoryKey = CATEGORIES.some((entry) => entry.key === category)
    ? (category as DocumentCategory)
    : null;
  const docs = await documents
    .find({ businessId, ...(categoryKey ? { category: categoryKey } : {}) })
    .sort({ updatedAt: -1 })
    .limit(200)
    .toArray();

  const versions = docs.reduce((sum, doc) => sum + doc.versions.length, 0);
  const unscanned = docs.filter((doc) => {
    const latest = doc.versions[doc.versions.length - 1];
    return latest && latest.scanStatus !== "clean";
  }).length;
  const linked = docs.filter((doc) => doc.entityId).length;

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Documents
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Document vault
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Private storage for certificates, invoices, agreements, contracts and
          employee records, with versions, links and an audit history.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Documents" value={docs.length} hint="In this view" icon="file" />
        <StatCard label="Versions kept" value={versions} hint="Originals are never overwritten" icon="layers" tone="sky" />
        <StatCard label="Unscanned / flagged" value={unscanned} hint="Latest versions" icon="shield" tone="gold" />
        <StatCard label="Linked records" value={linked} hint="Purchases, parties, staff…" icon="database" tone="violet" />
      </div>

      {!storageReady && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[10.5px] leading-relaxed text-amber-800">
          <strong>File storage is not configured.</strong> Set S3_BUCKET,
          S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY (and optionally S3_ENDPOINT,
          S3_REGION) to enable private uploads. Until then documents cannot be
          stored.
        </div>
      )}
      {!process.env.MALWARE_SCANNER_URL && (
        <div className="rounded-2xl border border-line bg-white px-4 py-3 text-[10.5px] leading-relaxed text-ink-500">
          No malware scanner is configured, so new files are marked
          <strong> unscanned</strong>. Downloads are blocked while a scan is
          pending or if a file is flagged.
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <SectionCard
          title="Files"
          description="Newest first. Every download is written to the document history."
          action={<Badge tone="neutral">{docs.length} shown</Badge>}
        >
          {docs.length === 0 ? (
            <EmptyState
              icon="file"
              title="No documents yet"
              body="Upload the registration certificate or a supplier agreement to begin."
            />
          ) : (
            <ul className="divide-y divide-line/70">
              {docs.map((doc) => {
                const latest = doc.versions[doc.versions.length - 1];
                return (
                  <li key={doc._id} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-ink-900">
                          {doc.title}
                          <Badge tone="neutral">{doc.category.replace(/_/g, " ")}</Badge>
                          <Badge tone={doc.visibility === "members" ? "sky" : doc.visibility === "financials" ? "violet" : "amber"}>
                            {doc.visibility}
                          </Badge>
                        </p>
                        <p className="text-[9px] font-semibold text-ink-400">
                          {latest ? `${latest.fileName} · ${fileSize(latest.size)} · v${latest.version}` : "No file"}
                          {doc.entityType || doc.entityId
                            ? ` · linked to ${doc.entityType || "record"} ${doc.entityId}`
                            : ""}
                          {" · "}{formatDateTime(doc.updatedAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {latest && (
                          <Badge tone={scanTone[latest.scanStatus] ?? "neutral"}>
                            {latest.scanStatus === "clean" ? "Scanned" : latest.scanStatus}
                          </Badge>
                        )}
                        <Link
                          href={`/api/documents/${doc._id}/download`}
                          className="rounded-lg border border-line bg-white px-2.5 py-1 text-[9px] font-bold text-brand-700 hover:border-brand-200"
                        >
                          Download
                        </Link>
                      </div>
                    </div>
                    <p className="text-[8.5px] font-semibold text-ink-300">
                      {doc.versions.length} version{doc.versions.length === 1 ? "" : "s"} · {doc.audit.length} audit entries
                      {latest?.scanNote ? ` · ${latest.scanNote}` : ""}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Upload a document" description="PDF, image, CSV or text up to 10 MB.">
            {!storageReady ? (
              <p className="text-[10.5px] leading-relaxed text-ink-400">
                Configure private S3-compatible storage first; nothing is stored
                locally.
              </p>
            ) : canManage ? (
              <form
                action="/api/documents/upload"
                method="post"
                encType="multipart/form-data"
                className="space-y-2.5"
              >
                <input type="hidden" name="businessId" value={businessId} />
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Title</span>
                  <input name="title" maxLength={120} placeholder="VAT certificate 2082" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Category</span>
                  <select name="category" defaultValue="registration" className={inputClass}>
                    {CATEGORIES.map((entry) => (
                      <option key={entry.key} value={entry.key}>{entry.label}</option>
                    ))}
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Linked record</span>
                    <select name="entityType" defaultValue="" className={inputClass}>
                      <option value="">None</option>
                      <option value="purchase">Purchase</option>
                      <option value="sale">Sale</option>
                      <option value="party">Customer / supplier</option>
                      <option value="employee">Employee</option>
                      <option value="project">Project</option>
                      <option value="opening_stock">Opening stock</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-ink-600">Record ID</span>
                    <input name="entityId" maxLength={80} placeholder="Optional" className={inputClass} />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Who can open it</span>
                  <select name="visibility" defaultValue="members" className={inputClass}>
                    <option value="members">Any team member</option>
                    <option value="financials">Financials / accounting access</option>
                    <option value="settings">Settings access only</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">File</span>
                  <input
                    name="file"
                    type="file"
                    required
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt"
                    className="w-full rounded-lg border border-line bg-white px-2.5 py-2 text-[10.5px] font-semibold text-ink-600 file:mr-2 file:rounded-md file:border-0 file:bg-ink-950 file:px-2.5 file:py-1 file:text-[9.5px] file:font-bold file:text-white"
                  />
                </label>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-ink-950 px-5 py-2.5 text-[12px] font-extrabold text-white hover:bg-ink-800"
                >
                  Upload securely
                </button>
              </form>
            ) : (
              <p className="text-[10.5px] text-ink-400">
                Uploading needs Business settings or Financials access.
              </p>
            )}
          </SectionCard>

          <SectionCard title="Filter" description="By document category.">
            <div className="flex flex-wrap gap-1.5">
              <Link
                href={`/business/${businessId}/documents`}
                className={`rounded-lg px-2.5 py-1.5 text-[9.5px] font-bold ${!category ? "bg-ink-950 text-white" : "border border-line bg-white text-ink-500"}`}
              >
                All
              </Link>
              {CATEGORIES.map((entry) => (
                <Link
                  key={entry.key}
                  href={`/business/${businessId}/documents?category=${entry.key}`}
                  className={`rounded-lg px-2.5 py-1.5 text-[9.5px] font-bold ${category === entry.key ? "bg-ink-950 text-white" : "border border-line bg-white text-ink-500"}`}
                >
                  {entry.label}
                </Link>
              ))}
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
