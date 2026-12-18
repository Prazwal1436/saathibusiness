/**
 * Date-range helpers for reports and registers. Inputs come from URL search
 * params as `yyyy-mm-dd`; the returned range is inclusive of the whole day.
 */

export interface DateRange {
  from: Date;
  to: Date;
  fromInput: string;
  toInput: string;
}

function toInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseInput(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseDateRange(
  fromRaw?: string,
  toRaw?: string,
): DateRange {
  const now = new Date();
  const from = parseInput(fromRaw) ?? new Date(now.getFullYear(), now.getMonth(), 1);
  const to = parseInput(toRaw) ?? now;
  from.setHours(0, 0, 0, 0);
  to.setHours(23, 59, 59, 999);
  if (from > to) {
    return {
      from: new Date(to.getFullYear(), to.getMonth(), to.getDate()),
      to: new Date(from.getFullYear(), from.getMonth(), from.getDate(), 23, 59, 59, 999),
      fromInput: toInput(to),
      toInput: toInput(from),
    };
  }
  return { from, to, fromInput: toInput(from), toInput: toInput(to) };
}

export function addMonths(date: Date, months: number): Date {
  const next = new Date(date);
  const day = next.getDate();
  next.setDate(1);
  next.setMonth(next.getMonth() + months);
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(day, lastDay));
  return next;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function startOfMonth(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

export function addInterval(
  date: Date,
  interval:
    | "daily"
    | "weekly"
    | "monthly"
    | "quarterly"
    | "four_monthly"
    | "half_yearly"
    | "yearly",
): Date {
  switch (interval) {
    case "daily":
      return addDays(date, 1);
    case "weekly":
      return addDays(date, 7);
    case "monthly":
      return addMonths(date, 1);
    case "quarterly":
      return addMonths(date, 3);
    case "four_monthly":
      return addMonths(date, 4);
    case "half_yearly":
      return addMonths(date, 6);
    case "yearly":
      return addMonths(date, 12);
  }
}

/**
 * The fiscal block that contains `now`, e.g. a 4-month VAT period. Blocks are
 * counted from the fiscal year start month, not from January.
 */
export function fiscalPeriodRange(
  now: Date,
  startMonth: number,
  months: number,
): { from: Date; to: Date } {
  const safeStart = Math.min(12, Math.max(1, startMonth));
  const safeMonths = Math.max(1, Math.min(12, months));

  let fiscalStart = new Date(now.getFullYear(), safeStart - 1, 1);
  if (fiscalStart > now) {
    fiscalStart = new Date(now.getFullYear() - 1, safeStart - 1, 1);
  }
  const monthOffset =
    (now.getFullYear() - fiscalStart.getFullYear()) * 12 +
    (now.getMonth() - fiscalStart.getMonth());
  const block = Math.floor(monthOffset / safeMonths) * safeMonths;

  const from = new Date(fiscalStart.getFullYear(), fiscalStart.getMonth() + block, 1);
  const to = new Date(
    from.getFullYear(),
    from.getMonth() + safeMonths,
    0,
    23,
    59,
    59,
    999,
  );
  return { from, to };
}
