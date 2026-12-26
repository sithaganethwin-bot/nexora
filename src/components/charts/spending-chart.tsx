"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3 } from "lucide-react";
import type { TransactionRecord } from "@/types/database";
import { getAvailableCurrencies } from "@/lib/currency";
import { formatCurrency } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";

interface SpendingChartProps {
  transactions: TransactionRecord[];
  title?: string;
  description?: string;
}

type Granularity = "daily" | "weekly" | "monthly";
type RangeDays = "7" | "30" | "90" | "365" | "all";

function getWeekStart(d: Date): string {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  date.setDate(diff);
  return date.toISOString().slice(0, 10);
}

export function SpendingChart({
  transactions,
  title = "Spending Analytics",
  description = "Recorded campaign expenditure grouped by period for a single selected currency.",
}: SpendingChartProps) {
  const [granularity, setGranularity] = React.useState<Granularity>("daily");
  const [rangeDays, setRangeDays] = React.useState<RangeDays>("30");

  const expenses = React.useMemo(
    () => transactions.filter((t) => t.type === "campaign_expense"),
    [transactions]
  );

  const availableCurrencies = React.useMemo(() => {
    const found = getAvailableCurrencies(expenses);
    return found.length > 0 ? found : ["USD", "LKR"];
  }, [expenses]);

  const [selectedCurrency, setSelectedCurrency] = React.useState<string>(
    availableCurrencies[0] ?? "USD"
  );

  // Keep selectedCurrency valid if availableCurrencies changes
  React.useEffect(() => {
    if (!availableCurrencies.includes(selectedCurrency)) {
      setSelectedCurrency(availableCurrencies[0] ?? "USD");
    }
  }, [availableCurrencies, selectedCurrency]);

  const chartData = React.useMemo(() => {
    const cutoff =
      rangeDays === "all"
        ? null
        : new Date(Date.now() - Number(rangeDays) * 24 * 60 * 60 * 1000);

    const filtered = expenses.filter((t) => {
      if (t.currency.toUpperCase() !== selectedCurrency) return false;
      if (cutoff && new Date(t.occurred_at) < cutoff) return false;
      return true;
    });

    const buckets = new Map<string, number>();

    for (const tx of filtered) {
      const dt = new Date(tx.occurred_at);
      if (Number.isNaN(dt.getTime())) continue;
      let key = dt.toISOString().slice(0, 10);
      if (granularity === "weekly") {
        key = getWeekStart(dt);
      } else if (granularity === "monthly") {
        key = dt.toISOString().slice(0, 7);
      }
      buckets.set(key, (buckets.get(key) ?? 0) + Number(tx.amount));
    }

    return Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, amount]) => ({
        period,
        label:
          granularity === "monthly"
            ? new Date(`${period}-01`).toLocaleDateString("en-US", {
                month: "short",
                year: "2-digit",
              })
            : new Date(period).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              }),
        amount: Number(amount.toFixed(2)),
      }));
  }, [expenses, selectedCurrency, granularity, rangeDays]);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>
            {description} Showing <strong>{selectedCurrency}</strong> only.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={selectedCurrency}
            onValueChange={setSelectedCurrency}
          >
            <SelectTrigger
              className="h-9 w-[92px] text-xs font-medium"
              aria-label="Chart currency"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {availableCurrencies.map((code) => (
                <SelectItem key={code} value={code}>
                  {code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Tabs
            value={granularity}
            onValueChange={(v) => setGranularity(v as Granularity)}
          >
            <TabsList>
              <TabsTrigger value="daily">Daily</TabsTrigger>
              <TabsTrigger value="weekly">Weekly</TabsTrigger>
              <TabsTrigger value="monthly">Monthly</TabsTrigger>
            </TabsList>
          </Tabs>

          <Select
            value={rangeDays}
            onValueChange={(v) => setRangeDays(v as RangeDays)}
          >
            <SelectTrigger className="h-9 w-[124px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
              <SelectItem value="365">Last 12 months</SelectItem>
              <SelectItem value="all">All time</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>

      <CardContent>
        {chartData.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title={`No ${selectedCurrency} spending data in this period`}
            description={`Record ${selectedCurrency} campaign expenses in Transactions to see daily, weekly, and monthly trends here.`}
            className="py-10"
          />
        ) : (
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="nexoraSpendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#635BFF" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#635BFF" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#F1F5F9"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                  tickFormatter={(v) => `${selectedCurrency} ${v}`}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: "10px",
                    border: "1px solid #E5E7EB",
                    fontSize: "12px",
                    boxShadow: "0 4px 12px rgba(15,23,42,0.08)",
                  }}
                  formatter={(value: number) => [
                    `${selectedCurrency} ${formatCurrency(value, selectedCurrency)}`,
                    "Spend",
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="amount"
                  stroke="#635BFF"
                  strokeWidth={2}
                  fill="url(#nexoraSpendFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
