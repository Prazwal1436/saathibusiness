/**
 * All money in the database is stored as integer paisa (1 NPR = 100 paisa).
 * Never store or compare floating-point rupees.
 */

export function toPaisa(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Enter a valid amount.");
    return Math.round(value * 100);
  }
  const cleaned = value.replace(/[,\sरु]/g, "");
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) throw new Error("Enter a valid amount.");
  return Math.round(parsed * 100);
}

export function fromPaisa(paisa: number): number {
  return paisa / 100;
}

export function formatPaisa(paisa: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "NPR",
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: 2,
  }).format(paisa / 100);
}

export function formatPaisaPlain(paisa: number): string {
  return (paisa / 100).toFixed(2);
}

/** Percentage of a paisa amount, rounded to the nearest paisa. */
export function percentOf(paisa: number, rate: number): number {
  return Math.round((paisa * rate) / 100);
}
