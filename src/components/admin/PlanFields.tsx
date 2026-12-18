import { formatNpr, titleCase } from "@/lib/format";
import type { PlanDoc } from "@/lib/types";

const inputClass =
  "h-10 w-full rounded-xl border border-line bg-sand-50 px-3 text-[12px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none";

export function PlanFields({ plan }: { plan?: PlanDoc }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block">
        <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Plan name</span>
        <input name="name" required minLength={2} defaultValue={plan?.name} placeholder="Growth" className={inputClass} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Code</span>
        <input
          name="code"
          required
          minLength={2}
          defaultValue={plan?.code}
          placeholder="GROWTH"
          className={`${inputClass} uppercase`}
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Price (NPR)</span>
        <input
          name="priceNpr"
          type="number"
          min={0}
          step={1}
          required
          defaultValue={plan?.priceNpr ?? 0}
          className={inputClass}
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Billing interval</span>
        <select name="interval" defaultValue={plan?.interval ?? "monthly"} className={inputClass}>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Max users</span>
        <input name="maxUsers" type="number" min={1} required defaultValue={plan?.maxUsers ?? 5} className={inputClass} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Max branches</span>
        <input name="maxBranches" type="number" min={1} required defaultValue={plan?.maxBranches ?? 1} className={inputClass} />
      </label>
      <label className="block sm:col-span-2">
        <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">Short description</span>
        <input
          name="description"
          maxLength={300}
          defaultValue={plan?.description}
          placeholder="For growing shops that need VAT reports and multiple staff."
          className={inputClass}
        />
      </label>
      <label className="block sm:col-span-2">
        <span className="mb-1.5 block text-[10.5px] font-bold text-ink-600">
          Features <span className="font-medium text-ink-400">(one per line)</span>
        </span>
        <textarea
          name="features"
          rows={5}
          defaultValue={plan?.features.join("\n")}
          placeholder={"POS & invoicing\nVAT reports\nUp to 3 branches"}
          className="w-full resize-none rounded-xl border border-line bg-sand-50 px-3 py-2.5 text-[12px] font-medium text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:bg-white focus:outline-none"
        />
      </label>
    </div>
  );
}

export function PlanSummary({ plan }: { plan: PlanDoc }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-semibold text-ink-400">
      <span className="text-[12px] font-extrabold text-ink-900">
        {formatNpr(plan.priceNpr)}
        <span className="text-[9px] font-semibold text-ink-400">
          /{plan.interval === "monthly" ? "mo" : "yr"}
        </span>
      </span>
      <span>{plan.maxUsers} users</span>
      <span>{plan.maxBranches} branch{plan.maxBranches === 1 ? "" : "es"}</span>
      <span>{titleCase(plan.status)}</span>
    </div>
  );
}
