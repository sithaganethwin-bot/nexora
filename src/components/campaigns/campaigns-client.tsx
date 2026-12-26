"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Loader2,
  Megaphone,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  CURRENCY_OPTIONS,
  FOREIGN_COUNTRY_OPTIONS,
  SERVICE_CATEGORIES,
  type AudienceMode,
  type AudienceRecord,
  type CampaignRecord,
  type CampaignStatus,
  type ProviderRecord,
  type ServiceRecord,
} from "@/types/database";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  createCampaignAction,
  deleteCampaignAction,
  updateCampaignAction,
  updateCampaignStatusAction,
} from "@/actions/campaigns";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";

interface CampaignsClientProps {
  campaigns: CampaignRecord[];
  audiences: AudienceRecord[];
  providers: ProviderRecord[];
  services: ServiceRecord[];
}

const STATUS_OPTIONS: CampaignStatus[] = [
  "draft",
  "scheduled",
  "active",
  "paused",
  "completed",
  "cancelled",
];

function statusVariant(status: CampaignStatus) {
  if (status === "active") return "success" as const;
  if (status === "scheduled") return "default" as const;
  if (status === "paused") return "warning" as const;
  if (status === "cancelled") return "danger" as const;
  return "secondary" as const;
}

export function CampaignsClient({
  campaigns,
  audiences,
  providers,
  services,
}: CampaignsClientProps) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CampaignRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<CampaignRecord | null>(null);
  const [cancelStatusTarget, setCancelStatusTarget] =
    React.useState<CampaignRecord | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [statusUpdatingId, setStatusUpdatingId] = React.useState<string | null>(
    null
  );

  // Filters
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [audienceFilter, setAudienceFilter] = React.useState<string>("all");
  const [page, setPage] = React.useState(1);
  const PAGE_SIZE = 20;

  // Form State
  const [name, setName] = React.useState("");
  const [audienceMode, setAudienceMode] = React.useState<AudienceMode>("sri_lanka");
  const [targetCountry, setTargetCountry] = React.useState("LK");
  const [serviceId, setServiceId] = React.useState<string>("none");
  const [serviceCategory, setServiceCategory] = React.useState("social_ads");
  const [providerId, setProviderId] = React.useState<string>("none");
  const [budget, setBudget] = React.useState("0");
  const [currency, setCurrency] = React.useState("USD");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [status, setStatus] = React.useState<CampaignStatus>("draft");
  const [notes, setNotes] = React.useState("");

  function openNew() {
    setEditing(null);
    setName("");
    setAudienceMode("sri_lanka");
    setTargetCountry("LK");
    setServiceId("none");
    setServiceCategory("social_ads");
    setProviderId(providers[0]?.id ?? "none");
    setBudget("0");
    setCurrency("USD");
    setStartDate("");
    setEndDate("");
    setStatus("draft");
    setNotes("");
    setDialogOpen(true);
  }

  function openEdit(c: CampaignRecord) {
    setEditing(c);
    setName(c.name);
    setAudienceMode(c.audience_mode);
    setTargetCountry(c.target_country);
    setServiceId(c.service_id ?? "none");
    setServiceCategory(c.service_category);
    setProviderId(c.preferred_provider_id ?? "none");
    setBudget(String(c.budget));
    setCurrency(c.currency);
    setStartDate(c.start_date ?? "");
    setEndDate(c.end_date ?? "");
    setStatus(c.status);
    setNotes(c.notes ?? "");
    setDialogOpen(true);
  }

  function handleAudienceModeChange(mode: AudienceMode) {
    setAudienceMode(mode);
    if (mode === "sri_lanka") {
      setTargetCountry("LK");
    } else if (targetCountry === "LK") {
      const foreignAud = audiences.find((a) => a.mode === "foreign");
      setTargetCountry(foreignAud?.country_codes?.[0] ?? "US");
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const matchedAudience = audiences.find((a) => a.mode === audienceMode);
      const payload = {
        name,
        audience_id: matchedAudience?.id ?? null,
        audience_mode: audienceMode,
        target_country: audienceMode === "sri_lanka" ? "LK" : targetCountry,
        service_id: serviceId === "none" ? null : serviceId,
        service_category: serviceCategory,
        preferred_provider_id: providerId === "none" ? null : providerId,
        budget: Number(budget) || 0,
        currency,
        start_date: startDate || null,
        end_date: endDate || null,
        status,
        notes: notes || null,
      };
      const res = editing
        ? await updateCampaignAction(editing.id, payload)
        : await createCampaignAction(payload);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(editing ? "Campaign updated" : "Campaign created");
      setDialogOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function applyStatusChange(c: CampaignRecord, next: CampaignStatus) {
    if (statusUpdatingId === c.id) return;
    setStatusUpdatingId(c.id);
    try {
      const res = await updateCampaignStatusAction(c.id, next);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Campaign "${c.name}" status set to ${next}`);
      setCancelStatusTarget(null);
      router.refresh();
    } finally {
      setStatusUpdatingId(null);
    }
  }

  function handleQuickStatus(c: CampaignRecord, next: CampaignStatus) {
    if (next === c.status || statusUpdatingId === c.id) return;
    if (next === "cancelled") {
      setCancelStatusTarget(c);
      return;
    }
    void applyStatusChange(c, next);
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await deleteCampaignAction(deleteTarget.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Deleted "${deleteTarget.name}"`);
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (audienceFilter !== "all" && c.audience_mode !== audienceFilter) return false;
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !c.target_country.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [campaigns, search, statusFilter, audienceFilter]);

  React.useEffect(() => {
    setPage(1);
  }, [search, statusFilter, audienceFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(pageStart, pageStart + PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
            Campaigns
          </h1>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Plan, budget, schedule, and monitor legitimate multi-provider advertising campaigns.
          </p>
        </div>
        <Button size="sm" onClick={openNew}>
          <Plus className="h-4 w-4" />
          New Campaign
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
              <Input
                placeholder="Search campaigns..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={audienceFilter} onValueChange={setAudienceFilter}>
                <SelectTrigger className="w-[140px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Audiences</SelectItem>
                  <SelectItem value="sri_lanka">Sri Lanka (LK)</SelectItem>
                  <SelectItem value="foreign">Foreign</SelectItem>
                </SelectContent>
              </Select>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[140px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  {STATUS_OPTIONS.map((st) => (
                    <SelectItem key={st} value={st} className="capitalize">
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {filtered.length === 0 ? (
            <EmptyState
              icon={Megaphone}
              title="No campaigns found"
              description="Create your first Sri Lanka or Foreign advertising campaign to monitor budgets, dates, and provider allocation."
              action={
                <Button size="sm" onClick={openNew}>
                  <Plus className="h-4 w-4" />
                  Create Campaign
                </Button>
              }
            />
          ) : (
            <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campaign</TableHead>
                  <TableHead>Audience</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Budget / Spent</TableHead>
                  <TableHead>Schedule</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginated.map((c) => {
                  const pct =
                    c.budget > 0
                      ? Math.min(100, Math.round((c.spent_amount / c.budget) * 100))
                      : 0;
                  return (
                    <TableRow key={c.id}>
                      <TableCell>
                        <Link
                          href={`/campaigns/${c.id}`}
                          className="font-medium text-[#111827] hover:text-[#635BFF] inline-flex items-center gap-1"
                        >
                          {c.name}
                          <ArrowUpRight className="h-3.5 w-3.5 text-[#94A3B8]" />
                        </Link>
                        <p className="text-[11px] text-[#64748B] capitalize">
                          {c.service_category.replace("_", " ")}
                        </p>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline">
                            {c.audience_mode === "sri_lanka"
                              ? "Sri Lanka"
                              : "Foreign"}
                          </Badge>
                          <span className="font-mono text-xs text-[#64748B]">
                            {c.target_country}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-[#475569]">
                        {c.provider?.name ?? "Unassigned"}
                      </TableCell>
                      <TableCell>
                        <div className="w-36 space-y-1">
                          <div className="flex items-center justify-between text-xs tabular-nums">
                            <span className="font-medium text-[#111827]">
                              {formatCurrency(c.spent_amount, c.currency)}
                            </span>
                            <span className="text-[#64748B]">
                              / {formatCurrency(c.budget, c.currency)}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                            <div
                              className="h-full rounded-full bg-[#635BFF]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-[#64748B]">
                        {c.start_date || c.end_date
                          ? `${formatDate(c.start_date)} → ${formatDate(c.end_date)}`
                          : "Unscheduled"}
                      </TableCell>
                      <TableCell>
                        <Select
                          value={c.status}
                          disabled={statusUpdatingId === c.id}
                          onValueChange={(v) =>
                            handleQuickStatus(c, v as CampaignStatus)
                          }
                        >
                          <SelectTrigger className="h-7 w-[112px] border-0 bg-transparent p-0 shadow-none">
                            <Badge variant={statusVariant(c.status)} className="capitalize">
                              {statusUpdatingId === c.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : null}
                              {c.status}
                            </Badge>
                          </SelectTrigger>
                          <SelectContent>
                            {STATUS_OPTIONS.map((st) => (
                              <SelectItem key={st} value={st} className="capitalize">
                                {st}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => openEdit(c)}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-[#EF4444]"
                            onClick={() => setDeleteTarget(c)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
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

      {/* Create / Edit Campaign Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit ${editing.name}` : "Create Campaign"}
            </DialogTitle>
            <DialogDescription>
              Configure audience targeting, approved service category, budget, schedule, and preferred provider.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="camp-name">Campaign Name</Label>
              <Input
                id="camp-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Q1 Brand Awareness — Colombo"
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Audience Mode</Label>
                <Select
                  value={audienceMode}
                  onValueChange={(v) =>
                    handleAudienceModeChange(v as AudienceMode)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sri_lanka">Sri Lanka (LK)</SelectItem>
                    <SelectItem value="foreign">Foreign Audience</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Target Country</Label>
                {audienceMode === "sri_lanka" ? (
                  <Input value="LK — Sri Lanka" disabled />
                ) : (
                  <Select
                    value={targetCountry}
                    onValueChange={setTargetCountry}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FOREIGN_COUNTRY_OPTIONS.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.code} — {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Approved Service Category</Label>
                <Select
                  value={serviceCategory}
                  onValueChange={setServiceCategory}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SERVICE_CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Catalogue Service (optional)</Label>
                <Select value={serviceId} onValueChange={setServiceId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {services.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="camp-budget">Budget</Label>
                <Input
                  id="camp-budget"
                  type="number"
                  step="0.01"
                  min="0"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  required
                />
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
            {editing ? (
              <p className="text-[11px] text-[#64748B]">
                Recorded spend (
                <span className="font-medium text-[#111827] tabular-nums">
                  {formatCurrency(editing.spent_amount, editing.currency)}
                </span>
                ) is managed exclusively through the Transactions ledger and cannot be edited here.
              </p>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="camp-start">Start Date</Label>
                <Input
                  id="camp-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="camp-end">End Date</Label>
                <Input
                  id="camp-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Preferred Provider</Label>
                <Select value={providerId} onValueChange={setProviderId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {providers.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select
                  value={status}
                  onValueChange={(v) => setStatus(v as CampaignStatus)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_OPTIONS.map((st) => (
                      <SelectItem key={st} value={st} className="capitalize">
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-notes">Campaign Notes</Label>
              <Textarea
                id="camp-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Objectives, creative guidelines, KPIs..."
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {editing ? "Save Changes" : "Create Campaign"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm Destructive Status Change to Cancelled */}
      <AlertDialog
        open={Boolean(cancelStatusTarget)}
        onOpenChange={(open) => {
          if (!open && statusUpdatingId !== cancelStatusTarget?.id) {
            setCancelStatusTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to change the status of{" "}
              <strong>{cancelStatusTarget?.name}</strong> to{" "}
              <strong>cancelled</strong>? No external provider APIs will be
              called, and existing financial records will remain intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={statusUpdatingId === cancelStatusTarget?.id}
            >
              Keep Current Status
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={statusUpdatingId === cancelStatusTarget?.id}
              onClick={(e) => {
                e.preventDefault();
                if (cancelStatusTarget) {
                  void applyStatusChange(cancelStatusTarget, "cancelled");
                }
              }}
            >
              {statusUpdatingId === cancelStatusTarget?.id ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Updating...
                </>
              ) : (
                "Confirm Cancelled"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes <strong>{deleteTarget?.name}</strong>. Campaigns with linked financial transactions cannot be deleted—mark them as cancelled or completed instead to preserve financial history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void handleDelete();
              }}
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete Campaign"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
