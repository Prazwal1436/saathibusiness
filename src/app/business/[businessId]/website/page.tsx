import { Suspense } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDateTime } from "@/lib/format";
import { formatPaisa } from "@/lib/money";
import { hasBusinessPermission, requireBusinessAccess } from "@/server/auth";
import { updateWebsiteAction } from "@/server/actions/website";
import { getOrCreateWebsite } from "@/server/website";

export default function WebsitePage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Website params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function Website({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { membership } = await requireBusinessAccess(businessId);
  const canEdit = hasBusinessPermission(membership, "settings");

  const website = await getOrCreateWebsite(businessId);
  const { orders, websiteInquiries } = await collections();
  const [inquiries, onlineOrders] = await Promise.all([
    websiteInquiries.find({ businessId }).sort({ createdAt: -1 }).limit(30).toArray(),
    orders.find({ businessId, channel: "online" }).sort({ createdAt: -1 }).limit(20).toArray(),
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Website
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Online storefront
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            A public page for your catalogue, services, inquiries and online orders.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={website.enabled ? "brand" : "neutral"}>
            {website.enabled ? "Published" : "Draft"}
          </Badge>
          <Link
            href={`/store/${website.slug}`}
            className="rounded-xl border border-line bg-white px-3.5 py-2 text-[11px] font-bold text-ink-500 hover:text-ink-900"
          >
            /store/{website.slug} →
          </Link>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
        <SectionCard title="Site settings" description="Saved instantly to your public page.">
          {canEdit ? (
            <ActionForm action={updateWebsiteAction} submitLabel="Save website" pendingLabel="Saving…" resetOnSuccess={false}>
              <input type="hidden" name="businessId" value={businessId} />
              <label className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2.5 text-[10.5px] font-bold text-ink-700">
                <input type="checkbox" name="enabled" defaultChecked={website.enabled} className="h-3.5 w-3.5 accent-brand-600" />
                Publish the website (customers can open it)
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Link code</span>
                  <input name="slug" required maxLength={60} defaultValue={website.slug} className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Theme colour</span>
                  <input name="themeColor" type="color" defaultValue={website.themeColor} className="h-9 w-full rounded-lg border border-line bg-white px-1" />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Headline</span>
                  <input name="headline" maxLength={140} defaultValue={website.headline} className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">About</span>
                  <textarea name="about" rows={3} maxLength={1200} defaultValue={website.about} className="w-full resize-none rounded-lg border border-line bg-sand-50 px-2.5 py-2 text-[11.5px] font-medium text-ink-950 focus:border-brand-400 focus:bg-white focus:outline-none" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Contact phone</span>
                  <input name="contactPhone" maxLength={30} defaultValue={website.contactPhone} className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Contact email</span>
                  <input name="contactEmail" type="email" maxLength={120} defaultValue={website.contactEmail} className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Address</span>
                  <input name="address" maxLength={180} defaultValue={website.address} className={inputClass} />
                </label>
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[10px] font-bold text-ink-600">Custom domain</span>
                  <input name="customDomain" maxLength={120} placeholder="shop.example.com" defaultValue={website.customDomain} className={inputClass} />
                  <span className="mt-1 block text-[8.5px] leading-relaxed text-ink-400">
                    DNS must point the domain at the Saathi deployment. The subdomain path works
                    immediately; custom-domain routing is a deployment step.
                  </span>
                </label>
              </div>

              <div className="rounded-xl border border-line bg-white p-3">
                <p className="mb-2 text-[9px] font-extrabold uppercase tracking-[0.1em] text-ink-400">Sections</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    ["catalogue", "Product catalogue", website.sections.catalogue],
                    ["services", "Services", website.sections.services],
                    ["contact", "Contact details", website.sections.contact],
                    ["inquiry", "Inquiry / quote form", website.sections.inquiry],
                    ["orders", "Online ordering", website.sections.orders],
                  ].map(([name, label, checked]) => (
                    <label key={String(name)} className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-600">
                      <input type="checkbox" name={String(name)} defaultChecked={Boolean(checked)} className="h-3.5 w-3.5 accent-brand-600" />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
            </ActionForm>
          ) : (
            <p className="text-[10.5px] text-ink-400">
              Only members with the Business settings permission can edit the website.
            </p>
          )}
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Inquiries & quote requests" description="Submitted from your public page.">
            {inquiries.length === 0 ? (
              <p className="text-[10.5px] text-ink-400">No inquiries yet.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {inquiries.map((entry) => (
                  <li key={entry._id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="min-w-0 flex-1 truncate text-[10.5px] font-bold text-ink-800">
                        {entry.name} · {entry.phone || entry.email || "no contact"}
                      </p>
                      <Badge tone={entry.kind === "quote" ? "violet" : "sky"}>{entry.kind}</Badge>
                    </div>
                    <p className="text-[9px] leading-relaxed text-ink-500">{entry.message}</p>
                    <p className="text-[8px] font-semibold text-ink-300">{formatDateTime(entry.createdAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Online orders" description="They enter the same order pipeline as counter orders.">
            {onlineOrders.length === 0 ? (
              <EmptyState icon="cart" title="No online orders" body="Orders placed on your public page appear here and in Orders." />
            ) : (
              <ul className="divide-y divide-line/70">
                {onlineOrders.map((order) => (
                  <li key={order._id} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <Link href={`/business/${businessId}/orders/${order._id}`} className="block truncate text-[10.5px] font-bold text-ink-800 hover:text-brand-700">
                        {order.orderNumber} · {order.customerName}
                      </Link>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {order.status.replace(/_/g, " ")} · {formatDateTime(order.createdAt)}
                      </p>
                    </div>
                    <span className="text-[10.5px] font-extrabold text-ink-800">{formatPaisa(order.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
