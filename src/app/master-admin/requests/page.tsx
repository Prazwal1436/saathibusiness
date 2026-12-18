import { Suspense } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, type BadgeTone } from "@/components/admin/Ui";
import { collections } from "@/lib/collections";
import { formatDateTime, formatNpr } from "@/lib/format";
import type { BusinessRequestDoc } from "@/lib/types";
import { requireMasterAdmin } from "@/server/auth";
import {
  approveBusinessRequestAction,
  rejectBusinessRequestAction,
} from "@/server/actions/master-admin";

export default function RequestsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Requests />
    </Suspense>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-sand-50 px-2.5 text-[11px] font-medium text-ink-950 focus:border-brand-400 focus:bg-white focus:outline-none";

const statusTone: Record<BusinessRequestDoc["status"], BadgeTone> = {
  pending: "amber",
  approved: "brand",
  rejected: "red",
};

async function Requests() {
  await requireMasterAdmin();
  const { businessRequests, plans } = await collections();
  const [requests, planDocs] = await Promise.all([
    businessRequests.find().sort({ createdAt: -1 }).limit(100).toArray(),
    plans.find().sort({ priceNpr: 1 }).toArray(),
  ]);

  const planById = new Map(planDocs.map((plan) => [plan._id, plan]));
  const pending = requests.filter((request) => request.status === "pending");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Sign-ups
          </p>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-[-0.035em] text-ink-950">
            Business requests
          </h1>
          <p className="mt-1 text-[12px] text-muted">
            Self-registered businesses are approved automatically on a 7-day trial. Anything
            still pending here is an older request awaiting review.
          </p>
        </div>
        <Badge tone={pending.length ? "amber" : "brand"} dot>
          {pending.length} pending
        </Badge>
      </div>

      {requests.length === 0 ? (
        <EmptyState
          icon="user-check"
          title="No requests yet"
          body="When someone registers at /register their business is created automatically on a 7-day trial and recorded here. Pending requests awaiting manual approval also appear here."
        />
      ) : (
        <div className="space-y-3">
          {requests.map((request) => {
            const requestedPlan = request.planId ? planById.get(request.planId) : null;
            return (
              <SectionCard
                key={request._id}
                title={request.businessName}
                description={`${request.contactName} · ${request.email}${request.phone ? ` · ${request.phone}` : ""}`}
                action={<Badge tone={statusTone[request.status]} dot>{request.status}</Badge>}
                className="overflow-hidden"
              >
                <div className="grid gap-4 lg:grid-cols-[1fr_0.9fr]">
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[11px] sm:grid-cols-3">
                    {[
                      ["Business type", request.businessType || "—"],
                      ["PAN / VAT", request.pan || "Not provided"],
                      ["Address", request.address || "Not provided"],
                      ["Interested plan", requestedPlan?.name ?? "Not sure yet"],
                      ["Requested", formatDateTime(request.createdAt)],
                      [
                        "Outcome",
                        request.status === "approved"
                          ? `Business created`
                          : request.status === "rejected"
                            ? request.reviewReason || "Rejected"
                            : "Awaiting review",
                      ],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">{label}</dt>
                        <dd className="mt-0.5 font-bold text-ink-800">{value}</dd>
                      </div>
                    ))}
                    {request.message && (
                      <div className="col-span-2 sm:col-span-3">
                        <dt className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">Message</dt>
                        <dd className="mt-0.5 font-semibold leading-relaxed text-ink-600">{request.message}</dd>
                      </div>
                    )}
                  </dl>

                  {request.status === "pending" ? (
                    <div className="space-y-3 border-t border-line pt-4 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
                      <ActionForm
                        action={approveBusinessRequestAction}
                        submitLabel="Approve & create business"
                        pendingLabel="Creating…"
                        resetOnSuccess={false}
                        className="space-y-2.5"
                      >
                        <input type="hidden" name="requestId" value={request._id} />
                        <div className="grid grid-cols-2 gap-2">
                          <label className="block">
                            <span className="mb-1 block text-[9px] font-bold text-ink-500">Plan</span>
                            <select name="planId" defaultValue={request.planId ?? ""} className={inputClass}>
                              <option value="">No plan yet</option>
                              {planDocs.map((plan) => (
                                <option key={plan._id} value={plan._id}>
                                  {plan.name} · {formatNpr(plan.priceNpr)}/{plan.interval === "monthly" ? "mo" : "yr"}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[9px] font-bold text-ink-500">Subscription</span>
                            <select name="status" defaultValue="trialing" className={inputClass}>
                              <option value="trialing">Trialing</option>
                              <option value="active">Active (paid)</option>
                            </select>
                          </label>
                        </div>
                      </ActionForm>

                      <form action={rejectBusinessRequestAction} className="flex items-center gap-2">
                        <input type="hidden" name="requestId" value={request._id} />
                        <input
                          name="reason"
                          placeholder="Rejection reason (optional)"
                          className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-sand-50 px-2.5 text-[11px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-red-300 focus:bg-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="inline-flex h-9 shrink-0 items-center rounded-lg border border-red-200 bg-white px-3 text-[10.5px] font-bold text-red-600 hover:bg-red-50"
                        >
                          Reject
                        </button>
                      </form>

                      <p className="flex items-start gap-1.5 text-[9px] leading-relaxed text-ink-400">
                        <Icon name="shield" size={10} className="mt-0.5 shrink-0" />
                        Approving creates a tenant scoped to this owner only — their data never mixes with another business.
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5 rounded-xl bg-sand-50 p-3.5 text-[10.5px] font-semibold leading-relaxed text-ink-500 lg:self-start">
                      <Icon name={request.status === "approved" ? "check-circle" : "alert"} size={14} className="mt-0.5 shrink-0 text-brand-600" />
                      <div>
                        {request.status === "approved" ? (
                          <>
                            Approved.{" "}
                            {request.createdBusinessId && (
                              <Link
                                href={`/master-admin/businesses/${request.createdBusinessId}`}
                                className="font-extrabold text-brand-700 hover:text-brand-800"
                              >
                                Open the business →
                              </Link>
                            )}
                          </>
                        ) : (
                          <>Rejected{request.reviewReason ? `: ${request.reviewReason}` : "."}</>
                        )}
                        <span className="block text-[9px] font-semibold text-ink-400">
                          Reviewed {request.reviewedAt ? formatDateTime(request.reviewedAt) : "—"}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </SectionCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
