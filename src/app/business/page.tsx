import { Suspense } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icons";
import { ActionForm } from "@/components/admin/ActionForm";
import { PageSkeleton } from "@/components/admin/Loading";
import { Badge, EmptyState, SectionCard, statusBadge } from "@/components/admin/Ui";
import { formatDate, formatNpr, titleCase } from "@/lib/format";
import { collections } from "@/lib/collections";
import { requireBusinessUser } from "@/server/auth";
import { createBusinessAction } from "@/server/actions/business";
import { logoutAction } from "@/server/actions/auth";
import { listBusinessesForUser } from "@/server/tenancy";

export default function BusinessHomePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BusinessHome />
    </Suspense>
  );
}

const inputClass =
  "h-10 w-full rounded-xl border border-line bg-sand-50 px-3 text-[12px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

async function BusinessHome() {
  const user = await requireBusinessUser();
  const { businessRequests } = await collections();
  const [rows, myRequests] = await Promise.all([
    listBusinessesForUser(user._id),
    businessRequests.find({ userId: user._id }).sort({ createdAt: -1 }).limit(5).toArray(),
  ]);
  const pendingRequests = myRequests.filter((request) => request.status === "pending");
  const rejectedRequests = myRequests.filter((request) => request.status === "rejected");

  return (
    <div className="min-h-screen bg-sand-50">
      <header className="border-b border-line bg-sand-50/90 backdrop-blur-xl">
        <div className="shell flex h-16 items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-ink-950 text-[10px] font-extrabold text-brand-300">
              SB
            </span>
            <span className="text-[13px] font-extrabold tracking-[-0.02em] text-ink-950">
              Saathi<span className="text-brand-600"> Business</span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="hidden rounded-full border border-line bg-white px-3 py-1.5 text-[10px] font-bold text-ink-500 sm:block">
              {user.name}
            </span>
            <form action={logoutAction}>
              <button
                type="submit"
                className="rounded-full border border-line bg-white px-3.5 py-1.5 text-[10.5px] font-bold text-ink-500 hover:text-ink-900"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="shell py-8 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
              Your workspace
            </p>
            <h1 className="mt-2 text-[28px] font-extrabold tracking-[-0.04em] text-ink-950">
              My businesses
            </h1>
            <p className="mt-1 text-[12px] text-muted">
              Every business here is separate. You only see the ones your account belongs to.
            </p>
          </div>
          <Badge tone="brand" dot>
            {rows.length} business{rows.length === 1 ? "" : "es"}
          </Badge>
        </div>

        {pendingRequests.map((request) => (
          <div
            key={request._id}
            className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 sm:px-5"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-amber-600 ring-1 ring-amber-200">
              <Icon name="clock" size={16} />
            </span>
            <div>
              <p className="text-[12.5px] font-extrabold text-amber-900">
                “{request.businessName}” is being reviewed
              </p>
              <p className="mt-0.5 text-[11px] font-semibold leading-relaxed text-amber-700">
                Requested {formatDate(request.createdAt)}. Once the Saathi team approves it and
                assigns a plan, this business opens here and you can sign in to manage it online.
                You can also create a business instantly below.
              </p>
            </div>
            <Badge tone="amber" dot>
              Pending
            </Badge>
          </div>
        ))}

        {rejectedRequests.map((request) => (
          <div
            key={request._id}
            className="mt-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 sm:px-5"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-red-500 ring-1 ring-red-200">
              <Icon name="alert" size={16} />
            </span>
            <div>
              <p className="text-[12.5px] font-extrabold text-red-800">
                “{request.businessName}” was not approved
              </p>
              <p className="mt-0.5 text-[11px] font-semibold leading-relaxed text-red-600">
                {request.reviewReason || "Please contact the Saathi team for details."} You can
                submit a new request or create the business instantly below.
              </p>
            </div>
            <Badge tone="red">Rejected</Badge>
          </div>
        ))}

        <div className="mt-6 grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
          <div className="space-y-3">
            {rows.length === 0 ? (
              <EmptyState
                icon="store"
                title="No businesses yet"
                body={
                  pendingRequests.length
                    ? "Your requested business appears here as soon as it is approved. Meanwhile you can open a business instantly with the form."
                    : "Create your first business using the form. You become its owner automatically — its data stays separate from every other business."
                }
              />
            ) : (
              rows.map((row) => (
                <Link
                  key={row.business._id}
                  href={`/business/${row.business._id}`}
                  className="group flex items-center gap-3.5 rounded-2xl border border-line bg-white p-4 shadow-card transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lift sm:p-5"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-[12px] font-extrabold text-brand-700">
                    {row.business.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-[14px] font-extrabold text-ink-950">
                        {row.business.name}
                      </p>
                      <Badge tone={row.membership.role === "owner" ? "brand" : row.membership.role === "admin" ? "sky" : "neutral"}>
                        {titleCase(row.membership.role)}
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate text-[10.5px] font-semibold text-ink-400">
                      {row.business.address || "No address"} · joined {formatDate(row.membership.createdAt)}
                    </p>
                  </div>
                  <div className="hidden text-right sm:block">
                    <p className="text-[11px] font-extrabold text-ink-800">
                      {row.plan?.name ?? "No plan"}
                    </p>
                    <p className="text-[9px] font-semibold text-ink-400">
                      {row.plan ? `${formatNpr(row.plan.priceNpr)}/${row.plan.interval === "monthly" ? "mo" : "yr"}` : "Ask admin to assign"}
                    </p>
                  </div>
                  <div className="hidden sm:block">
                    {statusBadge(row.subscription?.status ?? "no plan")}
                  </div>
                  <Icon
                    name="arrow-right"
                    size={16}
                    className="shrink-0 text-ink-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600"
                  />
                </Link>
              ))
            )}
          </div>

          <SectionCard title="Open a new business" description="You become the owner of anything you create here.">
            <ActionForm action={createBusinessAction} submitLabel="Create business" pendingLabel="Creating…">
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Business name</span>
                <input name="name" required minLength={2} placeholder="Sita Kirana Store" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">
                  Address <span className="font-medium text-ink-400">(optional)</span>
                </span>
                <input name="address" placeholder="Birtamod, Jhapa" className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">
                  PAN / VAT number <span className="font-medium text-ink-400">(optional)</span>
                </span>
                <input name="pan" placeholder="123456789" className={inputClass} />
              </label>
            </ActionForm>
          </SectionCard>
        </div>
      </main>
    </div>
  );
}
