"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Plus,
  ShieldAlert,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import {
  CURRENCY_OPTIONS,
  type CampaignRecord,
  type ProviderBalanceLogRecord,
  type ProviderRecord,
  type TransactionRecord,
  type TransactionType,
} from "@/types/database";
import { groupSumsByCurrency, type CurrencyTotal } from "@/lib/currency";
import { buildCsv, formatCurrency, formatDateTime } from "@/lib/utils";
import {
  deleteTransactionAction,
  recordTransactionAction,
} from "@/actions/transactions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";

interface TransactionsClientProps {
  transactions: TransactionRecord[];
  balanceLogs: ProviderBalanceLogRecord[];
  providers: ProviderRecord[];
  campaigns: CampaignRecord[];
}

function txTypeBadge(type: TransactionType) {
  if (type === "top_up") return "success" as const;
  if (type === "campaign_expense") return "default" as const;
  if (type === "refund") return "warning" as const;
  return "secondary" as const;
}

function CurrencyTotalList({
  totals,
  emptyLabel = "No records",
}: {
  totals: CurrencyTotal[];
  emptyLabel?: string;
}) {
  if (totals.length === 0) {
    return (
      <p className="mt-2.5 text-lg font-semibold text-[#94A3B8] tabular-nums">
        {emptyLabel}
      </p>
    );
  }
  return (
    <div className="mt-2.5 space-y-1">
      {totals.map((row) => (
        <p
          key={row.currency}
          className="text-lg font-semibold leading-tight text-[#111827] tabular-nums"
        >
          <span className="mr-1.5 text-xs font-medium text-[#64748B]">
            {row.currency}
          </span>
          {formatCurrency(row.total, row.currency)}
        </p>
      ))}
    </div>
  );
}

export function TransactionsClient({
  transactions,
  balanceLogs,
  providers,
  campaigns,
}: TransactionsClientProps) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] =
    React.useState<TransactionRecord | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [txPage, setTxPage] = React.useState(1);
  const TX_PAGE_SIZE = 20;

  // Filters
  const [typeFilter, setTypeFilter] = React.useState<string>("all");
  const [currencyFilter, setCurrencyFilter] = React.useState<string>("all");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");

  // Form state (manual entries only — verification_source is strictly server-enforced)
  const [type, setType] = React.useState<TransactionType>("top_up");
  const [providerId, setProviderId] = React.useState<string>("none");
  const [campaignId, setCampaignId] = React.useState<string>("none");
  const [amount, setAmount] = React.useState("");
  const [currency, setCurrency] = React.useState("USD");
  const [referenceCode, setReferenceCode] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [occurredAt, setOccurredAt] = React.useState("");
  const [updateBalance, setUpdateBalance] = React.useState(true);

  const filtered = React.useMemo(() => {
    return transactions.filter((t) => {
      if (typeFilter !== "all" && t.type !== typeFilter) return false;
      if (currencyFilter !== "all" && t.currency !== currencyFilter) return false;
      if (fromDate && new Date(t.occurred_at) < new Date(fromDate)) return false;
      if (toDate) {
        const end = new Date(toDate);
        end.setHours(23, 59, 59, 999);
        if (new Date(t.occurred_at) > end) return false;
      }
      return true;
    });
  }, [transactions, typeFilter, currencyFilter, fromDate, toDate]);

  // Scoped transactions for currency-separated KPI summaries
  const summaryTransactions = React.useMemo(() => {
    if (currencyFilter === "all") return transactions;
    return transactions.filter((t) => t.currency === currencyFilter);
  }, [transactions, currencyFilter]);

  const summaryProviders = React.useMemo(() => {
    if (currencyFilter === "all") return providers;
    return providers.filter((p) => p.currency === currencyFilter);
  }, [providers, currencyFilter]);

  // Currency-separated KPIs (never summing LKR + USD together)
  const topUpsByCurrency = React.useMemo(
    () =>
      groupSumsByCurrency(
        summaryTransactions.filter((t) => t.type === "top_up"),
        (t) => t.currency,
        (t) => t.amount
      ),
    [summaryTransactions]
  );

  const spendingByCurrency = React.useMemo(
    () =>
      groupSumsByCurrency(
        summaryTransactions.filter((t) => t.type === "campaign_expense"),
        (t) => t.currency,
        (t) => t.amount
      ),
    [summaryTransactions]
  );

  const currentMonth = new Date().toISOString().slice(0, 7);
  const monthlySpendingByCurrency = React.useMemo(
    () =>
      groupSumsByCurrency(
        summaryTransactions.filter(
          (t) =>
            t.type === "campaign_expense" &&
            t.occurred_at.startsWith(currentMonth)
        ),
        (t) => t.currency,
        (t) => t.amount
      ),
    [summaryTransactions, currentMonth]
  );

  const apiBalancesByCurrency = React.useMemo(
    () =>
      groupSumsByCurrency(
        summaryProviders.filter((p) => p.balance_source === "api_verified"),
        (p) => p.currency,
        (p) => p.current_balance
      ),
    [summaryProviders]
  );

  const manualBalancesByCurrency = React.useMemo(
    () =>
      groupSumsByCurrency(
        summaryProviders.filter((p) => p.balance_source === "manual"),
        (p) => p.currency,
        (p) => p.current_balance
      ),
    [summaryProviders]
  );

  React.useEffect(() => {
    setTxPage(1);
  }, [typeFilter, currencyFilter, fromDate, toDate]);

  const txTotalPages = Math.max(1, Math.ceil(filtered.length / TX_PAGE_SIZE));
  const safeTxPage = Math.min(txPage, txTotalPages);
  const txPageStart = (safeTxPage - 1) * TX_PAGE_SIZE;
  const paginatedTransactions = filtered.slice(
    txPageStart,
    txPageStart + TX_PAGE_SIZE
  );

  // Provider-wise expenditure grouped by BOTH provider AND currency
  const providerExpenditure = React.useMemo(() => {
    const map = new Map<
      string,
      { key: string; name: string; total: number; currency: string }
    >();
    for (const t of summaryTransactions) {
      if (t.type !== "campaign_expense") continue;
      const curr = t.currency.toUpperCase();
      const key = `${t.provider_id ?? "unassigned"}::${curr}`;
      const existing = map.get(key) ?? {
        key,
        name: t.provider?.name ?? "Unassigned Provider",
        total: 0,
        currency: curr,
      };
      existing.total += t.amount;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) =>
      a.currency === b.currency
        ? b.total - a.total
        : a.currency.localeCompare(b.currency)
    );
  }, [summaryTransactions]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const res = await recordTransactionAction({
        type,
        provider_id: providerId === "none" ? null : providerId,
        campaign_id: campaignId === "none" ? null : campaignId,
        amount: Number(amount),
        currency,
        reference_code: referenceCode || null,
        description: description || null,
        occurred_at: occurredAt || null,
        update_provider_balance: updateBalance,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Manual transaction recorded");
      setDialogOpen(false);
      setAmount("");
      setReferenceCode("");
      setDescription("");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await deleteTransactionAction(deleteTarget.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Transaction deleted and linked manual totals updated");
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  function handleExportCsv() {
    if (filtered.length === 0) {
      toast.error("No transactions to export.");
      return;
    }
    const csv = buildCsv(
      [
        "Date",
        "Type",
        "Provider",
        "Campaign",
        "Amount",
        "Currency",
        "Verification Source",
        "Reference",
        "Description",
      ],
      filtered.map((t) => [
        t.occurred_at,
        t.type,
        t.provider?.name ?? "",
        t.campaign?.name ?? "",
        t.amount,
        t.currency,
        t.verification_source,
        t.reference_code ?? "",
        t.description ?? "",
      ])
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `nexora-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} transactions to CSV`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
            Transactions & Finances
          </h1>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Manual financial ledger separated strictly by currency, with clear distinction between manual and API-verified balances.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button size="sm" onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            Record Manual Transaction
          </Button>
        </div>
      </div>

      {/* KPI Summary Cards — Strictly Separated by Currency */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Total Top-Ups</span>
              <ArrowDownLeft className="h-4 w-4 text-[#16A34A]" />
            </div>
            <CurrencyTotalList totals={topUpsByCurrency} emptyLabel="0.00" />
            <p className="mt-2 text-[11px] text-[#64748B]">
              Grouped by currency (no cross-currency sum)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Total Spending</span>
              <ArrowUpRight className="h-4 w-4 text-[#635BFF]" />
            </div>
            <CurrencyTotalList totals={spendingByCurrency} emptyLabel="0.00" />
            <p className="mt-2 text-[11px] text-[#64748B]">
              Recorded campaign expenses by currency
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Monthly Spending</span>
              <Calendar className="h-4 w-4 text-[#64748B]" />
            </div>
            <CurrencyTotalList
              totals={monthlySpendingByCurrency}
              emptyLabel="0.00"
            />
            <p className="mt-2 text-[11px] text-[#64748B]">
              Month of {currentMonth}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Provider Balances</span>
              <Wallet className="h-4 w-4 text-[#64748B]" />
            </div>
            <div className="mt-2.5 space-y-1.5 text-xs">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[#16A34A]">
                  API Verified
                </p>
                {apiBalancesByCurrency.length === 0 ? (
                  <p className="text-[#94A3B8]">None verified</p>
                ) : (
                  apiBalancesByCurrency.map((row) => (
                    <p
                      key={`api-${row.currency}`}
                      className="font-semibold text-[#111827] tabular-nums"
                    >
                      {row.currency} {formatCurrency(row.total, row.currency)}
                    </p>
                  ))
                )}
              </div>
              <div className="border-t border-[#F1F5F9] pt-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                  Manually Recorded
                </p>
                {manualBalancesByCurrency.length === 0 ? (
                  <p className="text-[#94A3B8]">None recorded</p>
                ) : (
                  manualBalancesByCurrency.map((row) => (
                    <p
                      key={`man-${row.currency}`}
                      className="font-semibold text-[#111827] tabular-nums"
                    >
                      {row.currency} {formatCurrency(row.total, row.currency)}
                    </p>
                  ))
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Provider-wise expenditure (grouped by provider + currency) */}
      {providerExpenditure.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Provider-wise Expenditure</CardTitle>
            <CardDescription>
              Recorded campaign spend separated by provider and currency.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {providerExpenditure.map((row) => (
                <div
                  key={row.key}
                  className="flex items-center justify-between rounded-[10px] border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate font-medium text-[#111827]">
                      {row.name}
                    </p>
                    <p className="text-[10px] font-mono text-[#64748B]">
                      {row.currency}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums text-[#111827]">
                    {formatCurrency(row.total, row.currency)}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Tabs defaultValue="ledger">
        <TabsList>
          <TabsTrigger value="ledger">
            Transaction Ledger ({filtered.length})
          </TabsTrigger>
          <TabsTrigger value="balances">
            Provider Balance History ({balanceLogs.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="ledger">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger className="w-[155px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="top_up">Top-Up</SelectItem>
                    <SelectItem value="campaign_expense">Campaign Expense</SelectItem>
                    <SelectItem value="refund">Refund</SelectItem>
                    <SelectItem value="adjustment">Adjustment</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={currencyFilter} onValueChange={setCurrencyFilter}>
                  <SelectTrigger className="w-[135px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Currencies</SelectItem>
                    {CURRENCY_OPTIONS.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-[148px] text-xs"
                  aria-label="From date"
                />
                <Input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-[148px] text-xs"
                  aria-label="To date"
                />
              </div>
            </CardHeader>

            <CardContent>
              {filtered.length === 0 ? (
                <EmptyState
                  icon={ArrowLeftRight}
                  title="No transactions recorded"
                  description="Record a manual top-up, campaign expense, refund, or adjustment to build your financial ledger."
                  action={
                    <Button size="sm" onClick={() => setDialogOpen(true)}>
                      <Plus className="h-4 w-4" />
                      Record Manual Transaction
                    </Button>
                  }
                />
              ) : (
                <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Provider / Campaign</TableHead>
                      <TableHead>Record Source</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedTransactions.map((tx) => (
                      <TableRow key={tx.id}>
                        <TableCell className="text-xs text-[#64748B] whitespace-nowrap">
                          {formatDateTime(tx.occurred_at)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={txTypeBadge(tx.type)}
                            className="capitalize"
                          >
                            {tx.type.replace("_", " ")}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <p className="text-xs font-medium text-[#111827]">
                            {tx.provider?.name ?? "—"}
                          </p>
                          {tx.campaign?.name ? (
                            <p className="text-[11px] text-[#64748B]">
                              Campaign: {tx.campaign.name}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              tx.verification_source === "api_verified"
                                ? "success"
                                : "outline"
                            }
                          >
                            {tx.verification_source === "api_verified"
                              ? "API Verified"
                              : "Manual Record"}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-[#64748B]">
                          {tx.reference_code ?? "—"}
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums whitespace-nowrap">
                          <span className="mr-1 text-[11px] font-normal text-[#64748B]">
                            {tx.currency}
                          </span>
                          {formatCurrency(tx.amount, tx.currency)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-[#EF4444]"
                            onClick={() => setDeleteTarget(tx)}
                            aria-label="Delete transaction"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {txTotalPages > 1 ? (
                  <div className="mt-4 flex items-center justify-between border-t border-[#F1F5F9] pt-3 text-xs text-[#64748B]">
                    <span>
                      Showing {txPageStart + 1}–
                      {Math.min(txPageStart + TX_PAGE_SIZE, filtered.length)} of{" "}
                      {filtered.length}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                        disabled={safeTxPage <= 1}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Prev
                      </Button>
                      <span className="px-2 tabular-nums">
                        {safeTxPage} / {txTotalPages}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setTxPage((p) => Math.min(txTotalPages, p + 1))
                        }
                        disabled={safeTxPage >= txTotalPages}
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="balances">
          <Card>
            <CardHeader>
              <CardTitle>Provider Balance History</CardTitle>
              <CardDescription>
                Chronological balance snapshots distinguishing API-verified checks from manually recorded updates.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {balanceLogs.length === 0 ? (
                <EmptyState
                  icon={Wallet}
                  title="No balance snapshots yet"
                  description="Synchronize a provider balance via API or record a manual balance-updating transaction."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>Provider</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Previous</TableHead>
                      <TableHead className="text-right">Recorded</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {balanceLogs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="text-xs text-[#64748B]">
                          {formatDateTime(log.checked_at)}
                        </TableCell>
                        <TableCell className="font-medium text-xs">
                          {log.provider?.name ?? "Provider"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              log.source === "api_verified"
                                ? "success"
                                : "outline"
                            }
                          >
                            {log.source === "api_verified"
                              ? "API Verified"
                              : "Manual Record"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              log.status === "success" ? "success" : "danger"
                            }
                          >
                            {log.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right text-xs text-[#64748B] tabular-nums">
                          {log.previous_balance !== null
                            ? `${log.currency} ${formatCurrency(
                                log.previous_balance,
                                log.currency
                              )}`
                            : "—"}
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">
                          {log.currency}{" "}
                          {formatCurrency(log.recorded_balance, log.currency)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Record Manual Transaction Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Manual Financial Transaction</DialogTitle>
            <DialogDescription>
              Log a manual top-up, campaign expense, refund, or adjustment. Manual entries are never marked as API-verified.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2 rounded-[9px] border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-[11px] text-[#475569]">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#635BFF]" />
            <span>
              <strong>Record Source: Manual Record</strong> — enforced server-side. Only external API synchronizations can produce API-verified balances.
            </span>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Transaction Type</Label>
                <Select
                  value={type}
                  onValueChange={(v) => setType(v as TransactionType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="top_up">Top-Up</SelectItem>
                    <SelectItem value="campaign_expense">Campaign Expense</SelectItem>
                    <SelectItem value="refund">Refund</SelectItem>
                    <SelectItem value="adjustment">Adjustment</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Currency</Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCY_OPTIONS.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tx-amount">Amount</Label>
                <Input
                  id="tx-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-ref">Reference / Invoice # (optional)</Label>
                <Input
                  id="tx-ref"
                  value={referenceCode}
                  onChange={(e) => setReferenceCode(e.target.value)}
                  placeholder="INV-2026-001 (unique if set)"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Provider (optional)</Label>
                <Select value={providerId} onValueChange={setProviderId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {providers.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({p.currency})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Campaign (optional)</Label>
                <Select value={campaignId} onValueChange={setCampaignId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {campaigns.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} ({c.currency})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tx-date">Date (optional)</Label>
              <Input
                id="tx-date"
                type="datetime-local"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tx-desc">Description</Label>
              <Textarea
                id="tx-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notes for this manual transaction..."
              />
            </div>

            {providerId !== "none" ? (
              <div className="flex items-center justify-between rounded-[10px] border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5">
                <div>
                  <p className="text-xs font-medium text-[#111827]">
                    Update provider manual balance
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    Adjusts the provider&apos;s manual balance only when currencies match.
                  </p>
                </div>
                <Switch
                  checked={updateBalance}
                  onCheckedChange={setUpdateBalance}
                />
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Save Manual Transaction
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Transaction Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete financial transaction?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the{" "}
              <strong className="capitalize">
                {deleteTarget?.type.replace("_", " ")}
              </strong>{" "}
              of{" "}
              <strong>
                {deleteTarget
                  ? `${deleteTarget.currency} ${formatCurrency(
                      deleteTarget.amount,
                      deleteTarget.currency
                    )}`
                  : ""}
              </strong>
              {deleteTarget?.reference_code ? (
                <>
                  {" "}
                  (Reference:{" "}
                  <code className="font-mono">{deleteTarget.reference_code}</code>)
                </>
              ) : null}
              . Any associated manual provider balance or campaign spending total
              will be reversed automatically.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete Transaction"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
