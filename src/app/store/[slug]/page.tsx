import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ActionForm } from "@/components/admin/ActionForm";
import { collections } from "@/lib/collections";
import { formatPaisa } from "@/lib/money";
import {
  createInquiryAction,
  placeOrderAction,
} from "@/server/actions/website";
import { resolveWebsite } from "@/server/website";

const inputClass =
  "h-10 w-full rounded-xl border border-line bg-white px-3 text-[12px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:outline-none";

export default function StorePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-sand-50">
          <p className="text-[12px] font-semibold text-ink-400">Opening the store…</p>
        </main>
      }
    >
      <Store params={params} />
    </Suspense>
  );
}

async function Store({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const resolved = await resolveWebsite({ slug });
  if (!resolved) notFound();
  const { business, website } = resolved;

  const { products } = await collections();
  const items = await products
    .find({ businessId: business._id, status: "active" })
    .sort({ name: 1 })
    .limit(200)
    .toArray();
  const goods = items.filter((item) => item.kind !== "service");
  const services = items.filter((item) => item.kind === "service");

  return (
    <main className="min-h-screen bg-sand-50">
      <header
        style={{ backgroundColor: website.themeColor }}
        className="px-5 py-10 text-white"
      >
        <div className="mx-auto max-w-4xl">
          <p className="text-[9px] font-extrabold uppercase tracking-[0.22em] text-white/70">
            Saathi Business
          </p>
          <h1 className="mt-2 text-[30px] font-extrabold tracking-[-0.03em]">
            {business.name}
          </h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-white/85">
            {website.headline}
          </p>
          {website.sections.contact && (
            <p className="mt-3 text-[11px] font-semibold text-white/75">
              {[website.address, website.contactPhone, website.contactEmail]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-4xl space-y-10 px-5 py-10">
        {website.about && (
          <p className="whitespace-pre-line text-[13px] leading-relaxed text-ink-600">
            {website.about}
          </p>
        )}

        {website.sections.catalogue && goods.length > 0 && (
          <section>
            <h2 className="text-[18px] font-extrabold tracking-[-0.02em] text-ink-950">
              Products
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {goods.map((product) => (
                <div
                  key={product._id}
                  className="rounded-2xl border border-line bg-white p-4 shadow-card"
                >
                  <p className="text-[12px] font-bold text-ink-900">{product.name}</p>
                  <p className="mt-0.5 text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-ink-400">
                    {product.category || "General"}
                  </p>
                  <p className="mt-2 text-[14px] font-extrabold text-ink-950">
                    {formatPaisa(product.wholesalePrice || product.salePrice)}
                  </p>
                  <p className="text-[9px] font-semibold text-ink-400">
                    {product.stockQty > 0
                      ? `${product.stockQty} ${product.unit} available`
                      : "Ask for availability"}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {website.sections.services && services.length > 0 && (
          <section>
            <h2 className="text-[18px] font-extrabold tracking-[-0.02em] text-ink-950">
              Services
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {services.map((service) => (
                <div
                  key={service._id}
                  className="rounded-2xl border border-line bg-white p-4 shadow-card"
                >
                  <p className="text-[12px] font-bold text-ink-900">{service.name}</p>
                  <p className="mt-0.5 text-[9px] font-semibold text-ink-400">
                    {service.servicePriceType ?? "fixed"} pricing
                  </p>
                  <p className="mt-2 text-[13px] font-extrabold text-ink-950">
                    {formatPaisa(service.salePrice)}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {website.sections.inquiry && (
          <section className="rounded-2xl border border-line bg-white p-5 shadow-card">
            <h2 className="text-[16px] font-extrabold text-ink-950">
              Ask a question or request a quotation
            </h2>
            <ActionForm
              action={createInquiryAction}
              submitLabel="Send"
              pendingLabel="Sending…"
              className="mt-3 space-y-3"
            >
              <input type="hidden" name="businessId" value={business._id} />
              <input name="company" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
              <div className="grid gap-3 sm:grid-cols-2">
                <input name="name" required placeholder="Your name" className={inputClass} />
                <input name="phone" placeholder="Phone" className={inputClass} />
                <input name="email" type="email" placeholder="Email" className={inputClass} />
                <select name="kind" defaultValue="inquiry" className={inputClass}>
                  <option value="inquiry">General inquiry</option>
                  <option value="quote">Quotation request</option>
                </select>
              </div>
              <textarea
                name="message"
                required
                rows={3}
                maxLength={1000}
                placeholder="What do you need?"
                className="w-full resize-none rounded-xl border border-line bg-white px-3 py-2.5 text-[12px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:outline-none"
              />
            </ActionForm>
          </section>
        )}

        {website.sections.orders && goods.length > 0 && (
          <section className="rounded-2xl border border-line bg-white p-5 shadow-card">
            <h2 className="text-[16px] font-extrabold text-ink-950">Place an order</h2>
            <p className="mt-1 text-[10.5px] leading-relaxed text-ink-400">
              The business confirms availability and payment after receiving it.
              Nothing is charged here.
            </p>
            <ActionForm
              action={placeOrderAction}
              submitLabel="Send order"
              pendingLabel="Sending…"
              className="mt-3 space-y-3"
            >
              <input type="hidden" name="businessId" value={business._id} />
              <input name="company" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
              <div className="grid gap-3 sm:grid-cols-2">
                <input name="customerName" required placeholder="Your name" className={inputClass} />
                <input name="phone" required placeholder="Phone" className={inputClass} />
                <input name="email" type="email" placeholder="Email" className={inputClass} />
                <input name="address" placeholder="Delivery address" className={inputClass} />
              </div>

              <div className="divide-y divide-line/60 rounded-xl border border-line">
                {goods.slice(0, 40).map((product) => (
                  <div key={product._id} className="flex items-center gap-3 px-3 py-2">
                    <input type="hidden" name="orderProductId" value={product._id} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-bold text-ink-800">{product.name}</p>
                      <p className="text-[9px] font-semibold text-ink-400">
                        {formatPaisa(product.wholesalePrice || product.salePrice)} · {product.stockQty} {product.unit} in stock
                      </p>
                    </div>
                    <input
                      name="orderQty"
                      type="number"
                      min="0"
                      step="0.001"
                      defaultValue="0"
                      aria-label={`Quantity for ${product.name}`}
                      className="h-8 w-20 rounded-lg border border-line bg-white px-2 text-[11px] font-semibold text-ink-950 focus:border-brand-400 focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <input name="note" maxLength={300} placeholder="Note (colour, size, delivery…)" className={inputClass} />
            </ActionForm>
          </section>
        )}
      </div>

      <footer className="border-t border-line px-5 py-6 text-center text-[10px] font-semibold text-ink-400">
        Powered by Saathi Business · {business.name}
      </footer>
    </main>
  );
}
