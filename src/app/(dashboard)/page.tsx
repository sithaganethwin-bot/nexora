import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  DollarSign,
  Megaphone,
  Server,
  TrendingDown,
  TrendingUp,
  Wallet,
  Activity,
} from "lucide-react";
import {
  fetchActivityLogs,
  fetchCampaigns,
  fetchProviders,
  fetchTransactions,
} from "@/lib/data";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";
import { groupSumsByCurrency } from "@/lib/currency";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SpendingChart } from "@/components/charts/spending-chart";

function getConnectionBadgeVariant(status: string) {
  if (status === "connected") return "success" as const;
  if (status === "error") return "danger" as const;
  if (status === "disconnected") return "warning" as const;
  return "secondary" as const;
}

function getSeverityDot(severity: string) {
  if (severity === "success") return "bg-[#16A34A]";
  if (severity === "error") return "bg-[#EF4444]";
  if (severity === "warning") return "bg-[#F59E0B]";
  return "bg-[#635BFF]";
}

export default async function DashboardOverviewPage() {
  const [
    { providers, error: providersError },
    { campaigns, error: campaignsError },
    { transactions, error: transactionsError },
    { logs },
  ] = await Promise.all([
    fetchProviders(),
    fetchCampaigns(),
    fetchTransactions(),
    fetchActivityLogs(12),
  ]);

  const dbError = providersError || campaignsError || transactionsError;

  const providerBalancesByCurrency = groupSumsByCurrency(
    providers,
    (p) => p.currency,
    (p) => p.current_balance
  );
  const activeProviders = providers.filter((p) => p.is_enabled).length;
  const connectedProviders = providers.filter(
    (p) => p.connection_status === "connected"
  ).length;

  const expenses = transactions.filter((t) => t.type === "campaign_expense");
  const spendingByCurrency = groupSumsByCurrency(
    expenses,
    (t) => t.currency,
    (t) => t.amount
  );

  // Compare current 30d vs previous 30d spending only when all expenses share a single currency
  const singleExpenseCurrency =
    spendingByCurrency.length === 1 ? spendingByCurrency[0].currency : null;
  const now = Date.now();
  const d30 = 30 * 24 * 60 * 60 * 1000;
  const current30Spend = singleExpenseCurrency
    ? expenses
        .filter((t) => now - new Date(t.occurred_at).getTime() <= d30)
        .reduce((sum, t) => sum + Number(t.amount || 0), 0)
    : 0;
  const prev30Spend = singleExpenseCurrency
    ? expenses
        .filter((t) => {
          const age = now - new Date(t.occurred_at).getTime();
          return age > d30 && age <= d30 * 2;
        })
        .reduce((sum, t) => sum + Number(t.amount || 0), 0)
    : 0;

  const spendDeltaPct =
    singleExpenseCurrency && prev30Spend > 0
      ? Math.round(((current30Spend - prev30Spend) / prev30Spend) * 100)
      : null;

  const activeCampaignsCount = campaigns.filter((c) => c.status === "active").length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
            Dashboard
          </h1>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Monitor your providers, campaigns and spending in one place.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/providers">Manage Providers</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/campaigns">
              New Campaign
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </div>

      {/* Database Query Error Alert */}
      {dbError ? (
        <div className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#B91C1C]">
          <strong>Database query error:</strong> {dbError}. Ensure all SQL migrations in{" "}
          <code className="font-mono">supabase/migrations/</code> have been applied.
        </div>
      ) : null}

      {/* 4 Summary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#64748B]">
                Total Provider Balance
              </p>
              <div className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-[#635BFF]/10 text-[#635BFF]">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 space-y-1">
              {providerBalancesByCurrency.length === 0 ? (
                <p className="text-2xl font-semibold tracking-[-0.02em] text-[#94A3B8] tabular-nums">
                  0.00
                </p>
              ) : (
                providerBalancesByCurrency.map((row) => (
                  <p
                    key={row.currency}
                    className="text-xl font-semibold tracking-[-0.02em] text-[#111827] tabular-nums"
                  >
                    <span className="mr-1.5 text-xs font-medium text-[#64748B]">
                      {row.currency}
                    </span>
                    {formatCurrency(row.total, row.currency)}
                  </p>
                ))
              )}
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[#64748B]">
              <span>
                Across {providers.length} configured provider
                {providers.length === 1 ? "" : "s"} (grouped by currency)
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#64748B]">
                Total Campaign Spending
              </p>
              <div className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-[#F1F5F9] text-[#475569]">
                <DollarSign className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 space-y-1">
              {spendingByCurrency.length === 0 ? (
                <p className="text-2xl font-semibold tracking-[-0.02em] text-[#94A3B8] tabular-nums">
                  0.00
                </p>
              ) : (
                spendingByCurrency.map((row) => (
                  <p
                    key={row.currency}
                    className="text-xl font-semibold tracking-[-0.02em] text-[#111827] tabular-nums"
                  >
                    <span className="mr-1.5 text-xs font-medium text-[#64748B]">
                      {row.currency}
                    </span>
                    {formatCurrency(row.total, row.currency)}
                  </p>
                ))
              )}
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[11px]">
              {spendDeltaPct !== null ? (
                <span
                  className={
                    spendDeltaPct <= 0
                      ? "inline-flex items-center gap-0.5 font-medium text-[#16A34A]"
                      : "inline-flex items-center gap-0.5 font-medium text-[#F59E0B]"
                  }
                >
                  {spendDeltaPct >= 0 ? (
                    <TrendingUp className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  {spendDeltaPct >= 0 ? `+${spendDeltaPct}%` : `${spendDeltaPct}%`}{" "}
                  vs prev 30d
                </span>
              ) : (
                <span className="text-[#64748B]">
                  {expenses.length} recorded expense
                  {expenses.length === 1 ? "" : "s"}
                </span>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#64748B]">
                Active Providers
              </p>
              <div className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-[#F0FDF4] text-[#16A34A]">
                <Server className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-2xl font-semibold tracking-[-0.02em] text-[#111827] tabular-nums">
              {activeProviders}
              <span className="ml-1 text-sm font-normal text-[#64748B]">
                / {providers.length}
              </span>
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[#64748B]">
              <CheckCircle2 className="h-3 w-3 text-[#16A34A]" />
              <span>{connectedProviders} API connected</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#64748B]">
                Total Campaigns
              </p>
              <div className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-[#F1F5F9] text-[#475569]">
                <Megaphone className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-2xl font-semibold tracking-[-0.02em] text-[#111827] tabular-nums">
              {campaigns.length}
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[#64748B]">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
              <span>{activeCampaignsCount} active right now</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Provider Overview Section (3 providers) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              Provider Overview
            </h2>
            <p className="text-xs text-[#64748B]">
              Live status, recorded balances, and approved service coverage.
            </p>
          </div>
          <Link
            href="/providers"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#635BFF] hover:underline"
          >
            View all providers
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {providers.length === 0 ? (
          <EmptyState
            icon={Server}
            title="No providers connected yet"
            description="Initialize your three external provider slots or add a new provider in Provider Management to track balances and services."
            action={
              <Button asChild size="sm">
                <Link href="/providers">Configure Providers</Link>
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {providers.slice(0, 3).map((provider) => (
              <Card key={provider.id} className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="truncate">{provider.name}</CardTitle>
                      <CardDescription className="mt-0.5 font-mono text-[11px]">
                        {provider.adapter_type}
                      </CardDescription>
                    </div>
                    <Badge
                      variant={getConnectionBadgeVariant(
                        provider.connection_status
                      )}
                    >
                      {provider.connection_status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 pt-1">
                  <div className="flex items-baseline justify-between rounded-[10px] border border-[#F1F5F9] bg-[#F8FAFC] px-3.5 py-2.5">
                    <div>
                      <p className="text-[11px] text-[#64748B]">
                        Current Balance
                      </p>
                      <p className="text-lg font-semibold text-[#111827] tabular-nums">
                        {formatCurrency(
                          provider.current_balance,
                          provider.currency
                        )}
                      </p>
                    </div>
                    <Badge
                      variant={
                        provider.balance_source === "api_verified"
                          ? "success"
                          : "outline"
                      }
                    >
                      {provider.balance_source === "api_verified"
                        ? "API Verified"
                        : "Manual"}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-[11px] text-[#64748B]">Last Sync</p>
                      <p className="mt-0.5 font-medium text-[#111827]">
                        {formatRelativeTime(provider.last_balance_sync_at)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#64748B]">
                        Approved Services
                      </p>
                      <p className="mt-0.5 font-medium text-[#111827] tabular-nums">
                        {provider.service_count ?? 0} mapped
                      </p>
                    </div>
                  </div>

                  <div className="pt-1">
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="w-full justify-between"
                    >
                      <Link href={`/providers?highlight=${provider.id}`}>
                        View details
                        <ArrowRight className="h-3.5 w-3.5 text-[#64748B]" />
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Spending Analytics Chart + Recent Activity */}
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <SpendingChart transactions={transactions} />
        </div>

        <Card className="flex flex-col">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>
                Campaigns, transactions & provider events
              </CardDescription>
            </div>
            <Link
              href="/activity-logs"
              className="text-xs font-medium text-[#635BFF] hover:underline"
            >
              All logs
            </Link>
          </CardHeader>
          <CardContent className="flex-1">
            {logs.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="No activity recorded"
                description="Provider syncs, campaign updates, and financial entries will appear here automatically."
                className="py-10"
              />
            ) : (
              <div className="space-y-3">
                {logs.slice(0, 7).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start gap-2.5 border-b border-[#F1F5F9] pb-3 last:border-0 last:pb-0"
                  >
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${getSeverityDot(
                        log.severity
                      )}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[#111827] leading-snug">
                        {log.message}
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-[#64748B]">
                        <span className="capitalize">{log.entity_type}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatRelativeTime(log.created_at)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
