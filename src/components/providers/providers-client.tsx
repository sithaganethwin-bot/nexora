"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Edit3,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  ScrollText,
  Server,
  ShieldCheck,
  Trash2,
  Wifi,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  CURRENCY_OPTIONS,
  type AdapterType,
  type ProviderBalanceLogRecord,
  type ProviderRecord,
} from "@/types/database";
import { ADAPTER_OPTIONS } from "@/lib/providers/constants";
import { formatCurrency, formatDateTime, formatRelativeTime } from "@/lib/utils";
import {
  createProviderAction,
  deleteProviderAction,
  initializeThreeProvidersAction,
  syncProviderBalanceAction,
  syncProviderServicesAction,
  testProviderConnectionAction,
  toggleProviderEnabledAction,
  updateProviderAction,
  updateProviderCredentialsAction,
} from "@/actions/providers";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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

interface ProvidersClientProps {
  providers: ProviderRecord[];
  balanceLogs: ProviderBalanceLogRecord[];
}

function connectionVariant(status: string) {
  if (status === "connected") return "success" as const;
  if (status === "error") return "danger" as const;
  if (status === "disconnected") return "warning" as const;
  return "secondary" as const;
}

function healthVariant(status: string) {
  if (status === "healthy") return "success" as const;
  if (status === "degraded") return "warning" as const;
  if (status === "down") return "danger" as const;
  return "outline" as const;
}

export function ProvidersClient({ providers, balanceLogs }: ProvidersClientProps) {
  const router = useRouter();
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ProviderRecord | null>(null);
  const [credProvider, setCredProvider] = React.useState<ProviderRecord | null>(null);
  const [logsProvider, setLogsProvider] = React.useState<ProviderRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<ProviderRecord | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  // Provider profile form state (balances are managed strictly via Transactions or Sync Balance)
  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [adapterType, setAdapterType] = React.useState<AdapterType>("provider_a");
  const [apiBaseUrl, setApiBaseUrl] = React.useState("");
  const [authHeaderName, setAuthHeaderName] = React.useState("Authorization");
  const [currency, setCurrency] = React.useState("USD");
  const [notes, setNotes] = React.useState("");

  // Credentials dialog state
  const [credBaseUrl, setCredBaseUrl] = React.useState("");
  const [credHeaderName, setCredHeaderName] = React.useState("Authorization");
  const [credApiKey, setCredApiKey] = React.useState("");
  const [credApiSecret, setCredApiSecret] = React.useState("");

  function openAddDialog() {
    setEditing(null);
    setName("");
    setSlug("");
    setAdapterType("provider_a");
    setApiBaseUrl("");
    setAuthHeaderName("Authorization");
    setCurrency("USD");
    setNotes("");
    setFormOpen(true);
  }

  function openEditDialog(p: ProviderRecord) {
    setEditing(p);
    setName(p.name);
    setSlug(p.slug);
    setAdapterType(p.adapter_type);
    setApiBaseUrl(p.api_base_url ?? "");
    setAuthHeaderName(p.auth_header_name || "Authorization");
    setCurrency(p.currency);
    setNotes(p.notes ?? "");
    setFormOpen(true);
  }

  function openCredDialog(p: ProviderRecord) {
    setCredProvider(p);
    setCredBaseUrl(p.api_base_url ?? "");
    setCredHeaderName(p.auth_header_name || "Authorization");
    setCredApiKey("");
    setCredApiSecret("");
  }

  async function handleSaveProvider(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name,
        slug:
          slug.trim() ||
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, ""),
        adapter_type: adapterType,
        api_base_url: apiBaseUrl || null,
        auth_header_name: authHeaderName,
        currency,
        notes: notes || null,
      };
      const res = editing
        ? await updateProviderAction(editing.id, payload)
        : await createProviderAction(payload);

      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(editing ? "Provider updated" : "Provider added");
      setFormOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveCredentials(e: React.FormEvent) {
    e.preventDefault();
    if (!credProvider) return;
    setSaving(true);
    try {
      const res = await updateProviderCredentialsAction({
        providerId: credProvider.id,
        apiBaseUrl: credBaseUrl,
        authHeaderName: credHeaderName,
        apiKey: credApiKey,
        apiSecret: credApiSecret || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Credentials encrypted and saved (${res.hint})`);
      setCredProvider(null);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection(p: ProviderRecord) {
    setBusyId(`test-${p.id}`);
    try {
      const res = await testProviderConnectionAction(p.id);
      if (res.ok) {
        toast.success(`${p.name}: ${res.message} (${res.latencyMs}ms)`);
      } else {
        toast.error(`${p.name}: ${"error" in res ? res.error : res.message}`);
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSyncBalance(p: ProviderRecord) {
    setBusyId(`sync-${p.id}`);
    try {
      const res = await syncProviderBalanceAction(p.id);
      if (res.ok) {
        toast.success(`${p.name}: ${res.message}`);
      } else {
        toast.error(`${p.name}: ${"error" in res ? res.error : res.message}`);
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSyncServices(p: ProviderRecord) {
    setBusyId(`svc-${p.id}`);
    try {
      const res = await syncProviderServicesAction(p.id);
      if (res.ok) {
        toast.success(`${p.name}: ${res.message}`);
      } else {
        toast.error(`${p.name}: ${res.error}`);
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggle(p: ProviderRecord, checked: boolean) {
    const res = await toggleProviderEnabledAction(p.id, checked);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${p.name} ${checked ? "enabled" : "disabled"}`);
    router.refresh();
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await deleteProviderAction(deleteTarget.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Deleted ${deleteTarget.name}`);
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  async function handleInitializeThree() {
    setSaving(true);
    try {
      const res = await initializeThreeProvidersAction();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Initialized 3 provider slots (Provider A, B, C)");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const providerLogs = React.useMemo(() => {
    if (!logsProvider) return [];
    return balanceLogs.filter((l) => l.provider_id === logsProvider.id);
  }, [balanceLogs, logsProvider]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
            Providers
          </h1>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Manage external advertising API providers, encrypted credentials, health checks, and balances.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {providers.length === 0 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={handleInitializeThree}
              disabled={saving}
            >
              Initialize 3 Default Slots
            </Button>
          ) : null}
          <Button size="sm" onClick={openAddDialog}>
            <Plus className="h-4 w-4" />
            Add Provider
          </Button>
        </div>
      </div>

      {providers.length === 0 ? (
        <EmptyState
          icon={Server}
          title="No providers configured"
          description="Initialize the 3 standard provider slots (Provider A, B, C) or add a custom external provider to begin tracking balances and API health."
          action={
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleInitializeThree} disabled={saving}>
                Initialize 3 Provider Slots
              </Button>
              <Button size="sm" onClick={openAddDialog}>
                <Plus className="h-4 w-4" />
                Add Provider
              </Button>
            </div>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {providers.map((p) => {
            const isTesting = busyId === `test-${p.id}`;
            const isSyncing = busyId === `sync-${p.id}`;
            const isSyncingServices = busyId === `svc-${p.id}`;
            const isBusy = isTesting || isSyncing || isSyncingServices;
            return (
              <Card key={p.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="truncate">{p.name}</CardTitle>
                      <CardDescription className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px]">
                        <span>{p.adapter_type}</span>
                        <span>•</span>
                        <span>{p.api_key_hint ?? "No API key"}</span>
                      </CardDescription>
                    </div>
                    <Switch
                      checked={p.is_enabled}
                      onCheckedChange={(checked) => handleToggle(p, checked)}
                      aria-label={`Enable ${p.name}`}
                    />
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <Badge variant={connectionVariant(p.connection_status)}>
                      {p.connection_status}
                    </Badge>
                    <Badge variant={healthVariant(p.health_status)}>
                      <Activity className="h-3 w-3" />
                      {p.health_status}
                    </Badge>
                    <Badge
                      variant={
                        p.balance_source === "api_verified" ? "success" : "outline"
                      }
                    >
                      {p.balance_source === "api_verified"
                        ? "API Verified"
                        : "Manual Record"}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="rounded-[10px] border border-[#F1F5F9] bg-[#F8FAFC] p-3.5">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[11px] font-medium text-[#64748B]">
                        Recorded Balance
                      </span>
                      <span className="text-[11px] font-mono text-[#64748B]">
                        {p.currency}
                      </span>
                    </div>
                    <p className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
                      {formatCurrency(p.current_balance, p.currency)}
                    </p>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-[#64748B]">
                      <span>Checked: {formatRelativeTime(p.last_checked_at)}</span>
                      <span>Services: {p.service_count ?? 0}</span>
                    </div>
                  </div>

                  {p.last_error_message ? (
                    <div className="flex items-start gap-2 rounded-[9px] border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-[11px] text-[#B91C1C]">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span className="line-clamp-2">{p.last_error_message}</span>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-3 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleTestConnection(p)}
                      disabled={isBusy}
                    >
                      {isTesting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Wifi className="h-3.5 w-3.5" />
                      )}
                      Test API
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSyncBalance(p)}
                      disabled={isBusy}
                    >
                      {isSyncing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Balance
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSyncServices(p)}
                      disabled={isBusy}
                    >
                      {isSyncingServices ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Layers className="h-3.5 w-3.5" />
                      )}
                      Services
                    </Button>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#F1F5F9] pt-3">
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openCredDialog(p)}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Credentials
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setLogsProvider(p)}
                      >
                        <ScrollText className="h-3.5 w-3.5" />
                        Logs
                      </Button>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => openEditDialog(p)}
                        aria-label={`Edit ${p.name}`}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setDeleteTarget(p)}
                        className="text-[#EF4444] hover:text-[#DC2626]"
                        aria-label={`Delete ${p.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Provider Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit ${editing.name}` : "Add External Provider"}
            </DialogTitle>
            <DialogDescription>
              Configure provider metadata and adapter format. Store API keys separately via the encrypted Credentials dialog.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveProvider} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="prov-name">Provider Name</Label>
                <Input
                  id="prov-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Provider A Ads"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prov-slug">Slug</Label>
                <Input
                  id="prov-slug"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="provider-a"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>API Adapter</Label>
                <Select
                  value={adapterType}
                  onValueChange={(v) => setAdapterType(v as AdapterType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ADAPTER_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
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

            <div className="space-y-1.5">
              <Label htmlFor="prov-url">API Base URL (optional)</Label>
              <Input
                id="prov-url"
                value={apiBaseUrl}
                onChange={(e) => setApiBaseUrl(e.target.value)}
                placeholder="https://api.provider.example"
              />
            </div>

            <div className="rounded-[9px] border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-[11px] text-[#475569]">
              Provider balances cannot be edited directly here. Record manual top-ups/expenses in <strong>Transactions</strong> or use <strong>Sync Balance</strong> for verified API updates.
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prov-notes">Notes</Label>
              <Textarea
                id="prov-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Approved advertising services, billing terms, or rate limits..."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {editing ? "Save Changes" : "Add Provider"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Secure Encrypted Credentials Dialog */}
      <Dialog
        open={Boolean(credProvider)}
        onOpenChange={(open) => !open && setCredProvider(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>API Credentials — {credProvider?.name}</DialogTitle>
            <DialogDescription>
              Secrets are encrypted server-side with AES-256-GCM and never returned to the browser.
            </DialogDescription>
          </DialogHeader>

          {credProvider?.api_key_hint ? (
            <div className="flex items-center justify-between rounded-[10px] border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 text-xs">
              <span className="flex items-center gap-2 text-[#475569]">
                <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
                Current stored key:
              </span>
              <code className="font-mono font-semibold text-[#111827]">
                {credProvider.api_key_hint}
              </code>
            </div>
          ) : null}

          <form onSubmit={handleSaveCredentials} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cred-url">API Base URL</Label>
              <Input
                id="cred-url"
                value={credBaseUrl}
                onChange={(e) => setCredBaseUrl(e.target.value)}
                placeholder="https://api.provider.example"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cred-header">Auth Header Name</Label>
              <Input
                id="cred-header"
                value={credHeaderName}
                onChange={(e) => setCredHeaderName(e.target.value)}
                placeholder="Authorization or X-API-Key"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cred-key">
                {credProvider?.api_key_hint ? "Replacement API Key" : "API Key"}
              </Label>
              <Input
                id="cred-key"
                type="password"
                autoComplete="new-password"
                value={credApiKey}
                onChange={(e) => setCredApiKey(e.target.value)}
                placeholder="Paste provider API key..."
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cred-secret">API Secret (optional, for HMAC adapters)</Label>
              <Input
                id="cred-secret"
                type="password"
                autoComplete="new-password"
                value={credApiSecret}
                onChange={(e) => setCredApiSecret(e.target.value)}
                placeholder="Optional signing secret..."
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCredProvider(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Encrypt & Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Provider Balance & Sync Logs Dialog */}
      <Dialog
        open={Boolean(logsProvider)}
        onOpenChange={(open) => !open && setLogsProvider(null)}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Sync & Balance Logs — {logsProvider?.name}</DialogTitle>
            <DialogDescription>
              Historical balance checks and synchronization outcomes (credentials are never logged).
            </DialogDescription>
          </DialogHeader>
          {providerLogs.length === 0 ? (
            <EmptyState
              icon={ScrollText}
              title="No balance logs yet"
              description="Synchronize balance or record a transaction for this provider to build its audit trail."
              className="py-8"
            />
          ) : (
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {providerLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between rounded-[10px] border border-[#E5E7EB] p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={log.status === "success" ? "success" : "danger"}
                      >
                        {log.status}
                      </Badge>
                      <Badge variant="outline">
                        {log.source === "api_verified" ? "API Verified" : "Manual"}
                      </Badge>
                    </div>
                    {log.error_message ? (
                      <p className="mt-1 text-[#B91C1C]">{log.error_message}</p>
                    ) : null}
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      {formatDateTime(log.checked_at)}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-semibold text-[#111827]">
                      {formatCurrency(log.recorded_balance, log.currency)}
                    </p>
                    {log.previous_balance !== null ? (
                      <p className="text-[11px] text-[#64748B]">
                        Prev: {formatCurrency(log.previous_balance, log.currency)}
                      </p>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete provider?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove <strong>{deleteTarget?.name}</strong> and its stored credentials and service mappings. Providers linked to any campaigns or financial transactions cannot be deleted — disable the provider instead to preserve your campaign and financial history.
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
                "Delete Provider"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
