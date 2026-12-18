import { NextResponse } from "next/server";
import { collections } from "@/lib/collections";
import { parseDateRange } from "@/lib/dates";
import { getSessionUser } from "@/server/session";
import { getSalesRegister } from "@/server/sales-register";

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Bikri Bivaran export. Authenticated and scoped to the requested business's
 * membership; returns exactly the register the page shows.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const url = new URL(request.url);
  const businessId = url.searchParams.get("businessId") ?? "";
  const { memberships } = await collections();
  const membership = await memberships.findOne({
    userId: user._id,
    businessId,
  });
  if (!membership) {
    return NextResponse.json(
      { error: "You do not have access to this business." },
      { status: 403 },
    );
  }

  const range = parseDateRange(
    url.searchParams.get("from") ?? undefined,
    url.searchParams.get("to") ?? undefined,
  );
  const register = await getSalesRegister(businessId, range);
  const format = url.searchParams.get("format") === "xls" ? "xls" : "csv";

  const headers = [
    "Date",
    "Customer",
    "Customer PAN",
    "Invoice number",
    "Invoice type",
    "Taxable",
    "Exempt",
    "Zero-rated",
    "VAT",
    "Total",
    "Adjustment",
    "Credit note",
  ];

  const rows = register.rows.map((row) => [
    row.date.toISOString().slice(0, 10),
    row.customerName,
    row.customerPan,
    row.invoiceNumber,
    row.invoiceType === "vat_invoice" ? "VAT" : "PAN",
    (row.taxable / 100).toFixed(2),
    (row.exempt / 100).toFixed(2),
    (row.zeroRated / 100).toFixed(2),
    (row.vat / 100).toFixed(2),
    (row.total / 100).toFixed(2),
    row.isAdjustment ? "Yes" : "No",
    row.creditNote,
  ]);

  const totals = [
    "Total",
    "",
    "",
    "",
    "",
    (register.totals.taxable / 100).toFixed(2),
    (register.totals.exempt / 100).toFixed(2),
    (register.totals.zeroRated / 100).toFixed(2),
    (register.totals.vat / 100).toFixed(2),
    (register.totals.total / 100).toFixed(2),
    "",
    "",
  ];

  const filename = `bikri-bivaran-${range.fromInput}-to-${range.toInput}`;

  if (format === "xls") {
    const cell = (value: unknown) =>
      `<td>${String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")}</td>`;
    const html = `<html><head><meta charset="utf-8" /></head><body><table border="1"><thead><tr>${headers
      .map((header) => `<th>${header}</th>`)
      .join("")}</tr></thead><tbody>${[...rows, totals]
      .map((row) => `<tr>${row.map(cell).join("")}</tr>`)
      .join("")}</tbody></table></body></html>`;
    return new NextResponse(html, {
      headers: {
        "content-type": "application/vnd.ms-excel; charset=utf-8",
        "content-disposition": `attachment; filename="${filename}.xls"`,
      },
    });
  }

  const csv = [headers, ...rows, totals]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");

  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}.csv"`,
    },
  });
}
