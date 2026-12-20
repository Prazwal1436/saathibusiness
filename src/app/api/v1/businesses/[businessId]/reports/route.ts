import { collections } from "@/lib/collections";
import { parseDateRange, type DateRange } from "@/lib/dates";
import { handle, json, requireApiBusiness } from "@/server/api";
import {
  getBalanceSheet,
  getPartyBalances,
  getProfitAndLoss,
  getRecentJournals,
  getStockRows,
  getTrialBalance,
  getVatSummary,
} from "@/server/operations";

function rangeFrom(url: URL): DateRange {
  return parseDateRange(
    url.searchParams.get("from") ?? undefined,
    url.searchParams.get("to") ?? undefined,
  );
}

/** The books at a glance: P&L, trial balance, VAT, stock and khata. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    await requireApiBusiness(businessId);
    const range = rangeFrom(new URL(request.url));
    const { sales } = await collections();
    const since = new Date();
    since.setMonth(since.getMonth() - 5);
    since.setDate(1);
    since.setHours(0, 0, 0, 0);
    const trendRows = await sales
      .aggregate<{ _id: string; total: number; count: number }>([
        { $match: { businessId, status: "posted", date: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$date" } },
            total: { $sum: "$total" },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray();
    const [profitAndLoss, trialBalance, vat, stock, partyBalances, balanceSheet, journals] =
      await Promise.all([
        getProfitAndLoss(businessId, range),
        getTrialBalance(businessId, range),
        getVatSummary(businessId, range),
        getStockRows(businessId),
        getPartyBalances(businessId),
        getBalanceSheet(businessId),
        getRecentJournals(businessId, 20),
      ]);

    return json({
      range: { from: range.from, to: range.to },
      profitAndLoss,
      trialBalance,
      vat,
      balanceSheet,
      stock: {
        itemCount: stock.length,
        value: stock.reduce((sum, row) => sum + row.value, 0),
        lowStock: stock.filter((row) => row.low).length,
        rows: stock.slice(0, 100),
      },
      parties: {
        receivable: partyBalances.reduce((sum, row) => sum + row.receivable, 0),
        payable: partyBalances.reduce((sum, row) => sum + row.payable, 0),
        top: partyBalances
          .filter((row) => row.receivable > 0 || row.payable > 0)
          .sort(
            (a, b) =>
              Math.max(b.receivable, b.payable) - Math.max(a.receivable, a.payable),
          )
          .slice(0, 10)
          .map((row) => ({ party: row.party, receivable: row.receivable, payable: row.payable })),
      },
      recentJournals: journals,
      salesTrend: trendRows.map((row) => ({
        month: row._id,
        total: row.total,
        count: row.count,
      })),
    });
  });
}
