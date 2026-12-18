import { Suspense } from "react";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import {
  Badge,
  EmptyState,
  SectionCard,
  type BadgeTone,
} from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDateTime } from "@/lib/format";
import { requireBusinessAccess } from "@/server/auth";
import { createSupportRequestAction } from "@/server/actions/support";

export default function SupportPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Support params={params} />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

const statusTone: Record<string, BadgeTone> = {
  open: "amber",
  in_progress: "sky",
  resolved: "brand",
};

async function Support({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  await requireBusinessAccess(businessId);

  const { supportRequests } = await collections();
  const requests = await supportRequests
    .find({ businessId })
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Support
        </p>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
          Talk to the Saathi team
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Questions about your subscription, setup, accounting or access. Replies
          appear on this page.
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <SectionCard title="Your requests" description="Newest first.">
          {requests.length === 0 ? (
            <EmptyState
              icon="mail"
              title="No requests yet"
              body="Send one with the form beside this card."
            />
          ) : (
            <ul className="divide-y divide-line/70">
              {requests.map((entry) => (
                <li key={entry._id} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] font-bold text-ink-800">
                        {entry.subject}
                      </p>
                      <p className="text-[8.5px] font-semibold text-ink-400">
                        {entry.category} · {entry.priority} · {formatDateTime(entry.createdAt)}
                      </p>
                    </div>
                    <Badge tone={statusTone[entry.status] ?? "neutral"}>
                      {entry.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <p className="rounded-lg bg-sand-50 px-2.5 py-1.5 text-[9.5px] leading-relaxed text-ink-500">
                    {entry.message}
                  </p>
                  {entry.response && (
                    <p className="rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-[9.5px] leading-relaxed text-brand-800">
                      Saathi: {entry.response}
                      {entry.respondedAt ? ` · ${formatDateTime(entry.respondedAt)}` : ""}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Send a request" description="No financial records are attached automatically.">
          <ActionForm action={createSupportRequestAction} submitLabel="Send request" pendingLabel="Sending…">
            <input type="hidden" name="businessId" value={businessId} />
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Subject</span>
              <input name="subject" required maxLength={120} placeholder="VAT report question" className={inputClass} />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Category</span>
                <select name="category" defaultValue="technical" className={inputClass}>
                  <option value="billing">Billing / subscription</option>
                  <option value="technical">Technical</option>
                  <option value="accounting">Accounting</option>
                  <option value="access">Access / permissions</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-ink-600">Priority</span>
                <select name="priority" defaultValue="normal" className={inputClass}>
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                </select>
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold text-ink-600">Message</span>
              <textarea
                name="message"
                required
                rows={5}
                maxLength={2000}
                placeholder="What happened, and what did you expect?"
                className="w-full resize-none rounded-lg border border-line bg-sand-50 px-2.5 py-2 text-[11.5px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none"
              />
            </label>
            <p className="text-[9px] leading-relaxed text-ink-400">
              Do not paste full PAN numbers or bank details. The platform team can
              see the request, not your books.
            </p>
          </ActionForm>
        </SectionCard>
      </div>
    </div>
  );
}
