import { fetchCampaigns, fetchTransactions } from "@/lib/data";
import { formatCurrency } from "@/lib/utils";
import type { CampaignRecord } from "@/types/database";
import { SpendingChart } from "@/components/charts/spending-chart";
import { AnalyticsErrorState } from "@/components/analytics/analytics-error-state";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface AudienceCurrencyBreakdown {
  currency: string;
  budget: number;
  spend: number;
}

function groupAudienceCampaignsByCurrency(
  campaigns: CampaignRecord[],
  mode: "sri_lanka" | "foreign"
): AudienceCurrencyBreakdown[] {
  const map = new Map<string, AudienceCurrencyBreakdown>();
  for (const c of campaigns) {
    if (c.audience_mode !== mode) continue;
    const curr = (c.currency || "USD").toUpperCase();
    const existing = map.get(curr) ?? { currency: curr, budget: 0, spend: 0 };
    existing.budget += Number(c.budget || 0);
    existing.spend += Number(c.spent_amount || 0);
    map.set(curr, existing);
  }
  return Array.from(map.values()).sort((a, b) =>
    a.currency.localeCompare(b.currency)
  );
}

export default async function SpendingAnalyticsPage() {
  const [
    { transactions, error: txError },
    { campaigns, error: campaignsError },
  ] = await Promise.all([fetchTransactions(), fetchCampaigns()]);

  const readError = txError || campaignsError;
  if (readError) {
    return <AnalyticsErrorState message={readError} />;
  }

  const lkByCurrency = groupAudienceCampaignsByCurrency(campaigns, "sri_lanka");
  const foreignByCurrency = groupAudienceCampaignsByCurrency(
    campaigns,
    "foreign"
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
          Spending Analytics
        </h1>
        <p className="mt-0.5 text-xs text-[#64748B]">
          Daily, weekly, and monthly campaign expenditure separated strictly by currency (no cross-currency summing).
        </p>
      </div>

      <SpendingChart
        transactions={transactions}
        title="Expenditure Over Time"
        description="Select a currency, granularity, and date range to inspect recorded campaign spend."
      />

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Sri Lanka Audience (LK) Budget vs. Spend</CardTitle>
            <CardDescription>
              Campaign budgets and recorded spend grouped by currency
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {lkByCurrency.length === 0 ? (
              <p className="py-4 text-xs text-[#64748B]">
                No Sri Lanka (LK) campaigns recorded yet.
              </p>
            ) : (
              lkByCurrency.map((row) => {
                const pct =
                  row.budget > 0
                    ? Math.min(100, Math.round((row.spend / row.budget) * 100))
                    : 0;
                return (
                  <div key={row.currency} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-base font-semibold tabular-nums text-[#111827]">
                        <span className="mr-1.5 text-xs font-medium text-[#64748B]">
                          {row.currency}
                        </span>
                        {formatCurrency(row.spend, row.currency)}
                      </span>
                      <span className="text-xs text-[#64748B] tabular-nums">
                        of {row.currency} {formatCurrency(row.budget, row.currency)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                      <div
                        className="h-full rounded-full bg-[#635BFF]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Foreign Audience Budget vs. Spend</CardTitle>
            <CardDescription>
              International campaign budgets and recorded spend grouped by currency
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {foreignByCurrency.length === 0 ? (
              <p className="py-4 text-xs text-[#64748B]">
                No Foreign campaigns recorded yet.
              </p>
            ) : (
              foreignByCurrency.map((row) => {
                const pct =
                  row.budget > 0
                    ? Math.min(100, Math.round((row.spend / row.budget) * 100))
                    : 0;
                return (
                  <div key={row.currency} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-base font-semibold tabular-nums text-[#111827]">
                        <span className="mr-1.5 text-xs font-medium text-[#64748B]">
                          {row.currency}
                        </span>
                        {formatCurrency(row.spend, row.currency)}
                      </span>
                      <span className="text-xs text-[#64748B] tabular-nums">
                        of {row.currency} {formatCurrency(row.budget, row.currency)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                      <div
                        className="h-full rounded-full bg-[#16A34A]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
