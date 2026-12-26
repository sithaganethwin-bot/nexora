import Link from "next/link";
import { Activity, ArrowRight, Server } from "lucide-react";
import { fetchProviders, fetchTransactions } from "@/lib/data";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { ReadErrorState } from "@/components/ui/read-error-state";

export default async function ProviderPerformancePage() {
  const [
    { providers, error: providersError },
    { balanceLogs, error: logsError },
  ] = await Promise.all([fetchProviders(), fetchTransactions()]);

  const loadError = providersError ?? logsError;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
            Provider Performance
          </h1>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Monitor API connection health, balance synchronization reliability, and recent errors across providers.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/providers">
            Run Live Checks
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>

      {loadError ? (
        <ReadErrorState
          title="Unable to load provider performance metrics"
          message={loadError}
        />
      ) : (
      <Card>
        <CardHeader>
          <CardTitle>Provider Reliability Matrix</CardTitle>
          <CardDescription>
            Calculated strictly from recorded API checks and synchronization logs.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {providers.length === 0 ? (
            <EmptyState
              icon={Server}
              title="No providers to monitor"
              description="Add external providers in Provider Management to track API health and sync success rates."
              action={
                <Button asChild size="sm">
                  <Link href="/providers">Go to Providers</Link>
                </Button>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Provider</TableHead>
                  <TableHead>Connection</TableHead>
                  <TableHead>Health</TableHead>
                  <TableHead>Sync Success Rate</TableHead>
                  <TableHead>Balance</TableHead>
                  <TableHead>Last Checked</TableHead>
                  <TableHead>Last Error</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {providers.map((p) => {
                  const logs = balanceLogs.filter((l) => l.provider_id === p.id);
                  const okCount = logs.filter((l) => l.status === "success").length;
                  const rate =
                    logs.length > 0
                      ? `${Math.round((okCount / logs.length) * 100)}% (${okCount}/${logs.length})`
                      : "No syncs yet";

                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        <p className="font-medium text-[#111827]">{p.name}</p>
                        <p className="font-mono text-[11px] text-[#64748B]">
                          {p.adapter_type}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            p.connection_status === "connected"
                              ? "success"
                              : p.connection_status === "error"
                              ? "danger"
                              : "secondary"
                          }
                        >
                          {p.connection_status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            p.health_status === "healthy"
                              ? "success"
                              : p.health_status === "down"
                              ? "danger"
                              : "outline"
                          }
                        >
                          <Activity className="h-3 w-3" />
                          {p.health_status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs tabular-nums text-[#475569]">
                        {rate}
                      </TableCell>
                      <TableCell className="font-medium tabular-nums">
                        {formatCurrency(p.current_balance, p.currency)}
                      </TableCell>
                      <TableCell className="text-xs text-[#64748B]">
                        {formatRelativeTime(p.last_checked_at)}
                      </TableCell>
                      <TableCell className="max-w-[220px] truncate text-xs text-[#B91C1C]">
                        {p.last_error_message ?? "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      )}
    </div>
  );
}
