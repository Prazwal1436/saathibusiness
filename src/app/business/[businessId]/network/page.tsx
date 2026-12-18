import { Suspense } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import {
  Badge,
  EmptyState,
  SectionCard,
  StatCard,
  type BadgeTone,
} from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { hasBusinessPermission, requireBusinessAccess } from "@/server/auth";
import {
  requestLinkAction,
  respondLinkAction,
  respondSharedAction,
  shareSaleAction,
} from "@/server/actions/network";

export default function NetworkPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Network params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const linkTone: Record<string, BadgeTone> = {
  requested: "amber",
  active: "brand",
  declined: "red",
  revoked: "neutral",
};

const shareTone: Record<string, BadgeTone> = {
  shared: "sky",
  accepted: "brand",
  disputed: "amber",
  rejected: "red",
};

async function Network({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { business, membership } = await requireBusinessAccess(businessId);
  const canManageLinks =
    hasBusinessPermission(membership, "settings") ||
    hasBusinessPermission(membership, "financials");
  const canShare = hasBusinessPermission(membership, "sales");
  const canReceive = hasBusinessPermission(membership, "purchases");

  const { networkLinks, sales, sharedInvoices } = await collections();
  const [links, incoming, outgoing, recentSales] = await Promise.all([
    networkLinks
      .find({
        $or: [
          { requestedByBusinessId: businessId },
          { targetBusinessId: businessId },
        ],
      })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray(),
    sharedInvoices
      .find({ retailerBusinessId: businessId })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray(),
    sharedInvoices
      .find({ supplierBusinessId: businessId })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray(),
    sales.find({ businessId, status: "posted" }).sort({ date: -1 }).limit(50).toArray(),
  ]);

  const activeLinks = links.filter((link) => link.status === "active");
  const pendingLinks = links.filter(
    (link) => link.status === "requested" && link.targetBusinessId === businessId,
  );
  const waitingToVerify = incoming.filter((share) => share.status === "shared");
  const partnerFor = (link: (typeof links)[number]) =>
    link.requestedByBusinessId === businessId ? link.targetName : link.requestedByName;

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Network
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Supplier &amp; retailer network
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Share a finalized invoice with a linked business so they can verify it
          instead of retyping it. Each business keeps its own books, stock and
          privacy; only the shared invoice snapshot crosses over.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active links" value={activeLinks.length} hint={`${links.length} total`} icon="users" />
        <StatCard label="Requests to answer" value={pendingLinks.length} hint="Someone wants to link" icon="clock" tone="gold" />
        <StatCard label="Invoices to verify" value={waitingToVerify.length} hint="Shared with you" icon="file" tone="sky" />
        <StatCard label="Shares sent" value={outgoing.length} hint="From your invoices" icon="receipt" tone="violet" />
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3 text-[10.5px] leading-relaxed text-brand-800">
        <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
        A shared invoice is a snapshot. Accepting creates an independent purchase
        in your own books with your own stock and supplier account; it never edits
        the supplier&apos;s records.
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4">
          <SectionCard title="Links" description="Two businesses exchange invoices only while a link is active.">
            {links.length === 0 ? (
              <EmptyState icon="users" title="No links yet" body="Ask a supplier or retailer for their link code (their business slug)." />
            ) : (
              <ul className="divide-y divide-line/70">
                {links.map((link) => (
                  <li key={link._id} className="space-y-1.5 py-2.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[10.5px] font-bold text-ink-800">{partnerFor(link)}</p>
                        <p className="text-[8.5px] font-semibold text-ink-400">
                          {link.requestedByName} requested · {formatDate(link.createdAt)}
                          {link.note ? ` · ${link.note}` : ""}
                        </p>
                      </div>
                      <Badge tone={linkTone[link.status] ?? "neutral"}>{link.status}</Badge>
                    </div>
                    {link.status === "requested" && link.targetBusinessId === businessId && canManageLinks && (
                      <ActionForm action={respondLinkAction} submitLabel="Save" className="flex items-center gap-2" submitClassName="!px-2.5 !py-1.5 !text-[9px]">
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="linkId" value={link._id} />
                        <select name="decision" defaultValue="accept" className={inputClass}>
                          <option value="accept">Accept link</option>
                          <option value="decline">Decline</option>
                        </select>
                      </ActionForm>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Invoices shared with you" description="Verify the goods, then accept as a purchase or dispute it.">
            {incoming.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No shared invoices yet.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {incoming.map((share) => (
                  <li key={share._id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[10.5px] font-bold text-ink-800">
                          {share.supplierName} · {share.saleNumber}
                          {share.revision > 1 ? ` (revision ${share.revision})` : ""}
                        </p>
                        <p className="text-[8.5px] font-semibold text-ink-400">
                          {share.reference} · {formatDate(share.invoiceDate)} · {share.lines.length} lines
                          {share.supplierPan ? ` · PAN ${share.supplierPan}` : ""}
                          {share.disputeNote ? ` · dispute: ${share.disputeNote}` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] font-extrabold text-ink-800">{formatPaisa(share.total)}</p>
                        <Badge tone={shareTone[share.status] ?? "neutral"}>{share.status}</Badge>
                      </div>
                    </div>

                    <p className="rounded-lg bg-sand-50 px-2.5 py-1.5 text-[8.5px] leading-relaxed text-ink-500">
                      {share.lines
                        .map((line) => `${line.name} × ${line.qty} @ ${formatPaisa(line.unitPrice)}`)
                        .join(" · ")}
                    </p>

                    {share.status !== "accepted" && canReceive && (
                      <ActionForm action={respondSharedAction} submitLabel="Respond" className="space-y-1.5" submitClassName="!px-2.5 !py-1.5 !text-[9px]">
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="sharedId" value={share._id} />
                        <div className="grid grid-cols-2 gap-2">
                          <select name="decision" defaultValue="accept" className={inputClass}>
                            <option value="accept">Accept &amp; create purchase</option>
                            <option value="dispute">Dispute / request correction</option>
                          </select>
                          <input name="note" maxLength={300} placeholder="Discrepancy note" className={inputClass} />
                        </div>
                      </ActionForm>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Shares you sent" description="The receiver verifies and accepts them in their own books.">
            {outgoing.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">You have not shared an invoice yet.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {outgoing.map((share) => (
                  <li key={share._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10px] font-bold text-ink-800">
                        {share.saleNumber} → {share.retailerBusinessId === businessId ? "you" : "linked business"}
                        {share.revision > 1 ? ` · r${share.revision}` : ""}
                      </p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {share.reference} · {formatPaisa(share.total)}
                        {share.respondedAt ? ` · answered ${formatDate(share.respondedAt)}` : ""}
                      </p>
                    </div>
                    <Badge tone={shareTone[share.status] ?? "neutral"}>{share.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4">
          {canManageLinks && (
            <SectionCard title="Ask to link a business" description="Use the other business's link code (its slug).">
              <ActionForm action={requestLinkAction} submitLabel="Send request" pendingLabel="Sending…">
                <input type="hidden" name="businessId" value={businessId} />
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Their link code</span>
                  <input name="targetSlug" required maxLength={60} placeholder="koshi-distributors" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Note</span>
                  <input name="note" maxLength={300} placeholder="We buy from you in Birtamod" className={inputClass} />
                </label>
              </ActionForm>
            </SectionCard>
          )}

          <SectionCard title="Share an invoice" description="Only posted invoices, and only over an active link.">
            {canShare && activeLinks.length > 0 && recentSales.length > 0 ? (
              <ActionForm action={shareSaleAction} submitLabel="Share invoice" pendingLabel="Sharing…">
                <input type="hidden" name="businessId" value={businessId} />
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Linked business</span>
                  <select name="linkId" required className={inputClass}>
                    {activeLinks.map((link) => (
                      <option key={link._id} value={link._id}>{partnerFor(link)}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Invoice</span>
                  <select name="saleId" required className={inputClass}>
                    {recentSales.map((sale) => (
                      <option key={sale._id} value={sale._id}>
                        {sale.invoiceNumber} · {sale.customerName} · {formatPaisa(sale.total)}
                      </option>
                    ))}
                  </select>
                </label>
              </ActionForm>
            ) : (
              <p className="text-[10.5px] leading-relaxed text-ink-400">
                {activeLinks.length === 0
                  ? "You need an active link first."
                  : canShare
                    ? "Post an invoice first."
                    : "Your role cannot share invoices."}
              </p>
            )}
          </SectionCard>

          <SectionCard title="Your link code">
            <p className="rounded-xl bg-sand-50 px-3 py-2.5 font-mono text-[11px] font-bold text-ink-800">{business.slug}</p>
            <p className="mt-2 text-[9px] leading-relaxed text-ink-400">
              Give this to a supplier or retailer so they can request a link with you.
            </p>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
