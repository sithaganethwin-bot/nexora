"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, Download, ScrollText, Search } from "lucide-react";
import { toast } from "sonner";
import type { ActivityLogRecord } from "@/types/database";
import { buildCsv, formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";

const PAGE_SIZE = 20;

function severityVariant(sev: string) {
  if (sev === "success") return "success" as const;
  if (sev === "error") return "danger" as const;
  if (sev === "warning") return "warning" as const;
  return "secondary" as const;
}

export function ActivityLogsClient({ logs }: { logs: ActivityLogRecord[] }) {
  const [search, setSearch] = React.useState("");
  const [entityFilter, setEntityFilter] = React.useState("all");
  const [severityFilter, setSeverityFilter] = React.useState("all");
  const [page, setPage] = React.useState(1);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (entityFilter !== "all" && log.entity_type !== entityFilter) return false;
      if (severityFilter !== "all" && log.severity !== severityFilter) return false;
      if (
        q &&
        !log.message.toLowerCase().includes(q) &&
        !log.action.toLowerCase().includes(q) &&
        !log.entity_type.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, search, entityFilter, severityFilter]);

  React.useEffect(() => {
    setPage(1);
  }, [search, entityFilter, severityFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(pageStart, pageStart + PAGE_SIZE);

  function handleExportCsv() {
    if (filtered.length === 0) {
      toast.error("No audit events to export.");
      return;
    }
    const csv = buildCsv(
      ["Timestamp", "Entity", "Action", "Severity", "Message"],
      filtered.map((l) => [
        l.created_at,
        l.entity_type,
        l.action,
        l.severity,
        l.message,
      ])
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `nexora-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} audit events to CSV`);
  }

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Workspace Audit Trail</CardTitle>
            <CardDescription>
              Showing {filtered.length} matching event(s). API secrets are never written to logs.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
            <Input
              placeholder="Search action or message..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          <Select value={entityFilter} onValueChange={setEntityFilter}>
            <SelectTrigger className="w-[140px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Entities</SelectItem>
              <SelectItem value="provider">Provider</SelectItem>
              <SelectItem value="audience">Audience</SelectItem>
              <SelectItem value="service">Service</SelectItem>
              <SelectItem value="campaign">Campaign</SelectItem>
              <SelectItem value="transaction">Transaction</SelectItem>
              <SelectItem value="auth">Auth</SelectItem>
              <SelectItem value="system">System</SelectItem>
            </SelectContent>
          </Select>

          <Select value={severityFilter} onValueChange={setSeverityFilter}>
            <SelectTrigger className="w-[135px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Severities</SelectItem>
              <SelectItem value="success">Success</SelectItem>
              <SelectItem value="info">Info</SelectItem>
              <SelectItem value="warning">Warning</SelectItem>
              <SelectItem value="error">Error</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>

      <CardContent>
        {filtered.length === 0 ? (
          <EmptyState
            icon={ScrollText}
            title={logs.length === 0 ? "No audit events yet" : "No matching audit events"}
            description={
              logs.length === 0
                ? "Actions performed across providers, audiences, services, campaigns, and transactions will appear here."
                : "Adjust your search or filter criteria to see more events."
            }
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Entity</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Severity</TableHead>
                  <TableHead>Message</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginated.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="whitespace-nowrap text-xs text-[#64748B]">
                      {formatDateTime(log.created_at)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {log.entity_type}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-[#475569]">
                      {log.action}
                    </TableCell>
                    <TableCell>
                      <Badge variant={severityVariant(log.severity)}>
                        {log.severity}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-[#111827]">
                      {log.message}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {totalPages > 1 ? (
              <div className="mt-4 flex items-center justify-between border-t border-[#F1F5F9] pt-3 text-xs text-[#64748B]">
                <span>
                  Showing {pageStart + 1}–{Math.min(pageStart + PAGE_SIZE, filtered.length)} of{" "}
                  {filtered.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={safePage <= 1}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </Button>
                  <span className="px-2 tabular-nums">
                    {safePage} / {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={safePage >= totalPages}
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
  );
}
