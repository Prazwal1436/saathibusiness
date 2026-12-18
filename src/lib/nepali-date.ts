import NepaliDate from "nepali-date-converter";

const NPT_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kathmandu",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Calendar date in Nepal, not the server's timezone. */
export function nptDateParts(value: Date): {
  year: number;
  month: number;
  day: number;
} {
  const parts = NPT_FORMAT.formatToParts(value);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day") };
}

/**
 * The converter reads local calendar fields, so feed it the Nepal calendar date
 * rather than the raw instant (which may be a different day in UTC).
 */
export function toNepaliDate(value: Date): NepaliDate {
  const { year, month, day } = nptDateParts(value);
  return NepaliDate.fromAD(new Date(year, month - 1, day));
}

export function formatBsDate(
  value: Date | string | null | undefined,
  language: "en" | "np" = "np",
): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return toNepaliDate(date).format("DD MMMM YYYY", language);
}

/** e.g. "18 Dec 2026 · ०३ पौष २०८३" */
export function formatDualDate(
  value: Date | string | null | undefined,
): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  const ad = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kathmandu",
  }).format(date);
  return `${ad} · ${formatBsDate(date)}`;
}
