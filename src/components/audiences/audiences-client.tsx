"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Edit3,
  Globe2,
  Loader2,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  CURRENCY_OPTIONS,
  FOREIGN_COUNTRY_OPTIONS,
  type AudienceConfigStatus,
  type AudienceMode,
  type AudienceRecord,
  type ProviderRecord,
} from "@/types/database";
import { formatCurrency } from "@/lib/utils";
import {
  initializeDefaultAudiencesAction,
  toggleAudienceEnabledAction,
  upsertAudienceAction,
} from "@/actions/audiences";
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

interface AudiencesClientProps {
  audiences: AudienceRecord[];
  providers: ProviderRecord[];
}

export function AudiencesClient({ audiences, providers }: AudiencesClientProps) {
  const router = useRouter();
  const [editingMode, setEditingMode] = React.useState<AudienceMode | null>(null);
  const [saving, setSaving] = React.useState(false);

  const lkAudience = audiences.find((a) => a.mode === "sri_lanka") ?? null;
  const foreignAudience = audiences.find((a) => a.mode === "foreign") ?? null;

  // Form state scoped strictly to the selected mode
  const [name, setName] = React.useState("");
  const [regionLabel, setRegionLabel] = React.useState("");
  const [selectedCountries, setSelectedCountries] = React.useState<string[]>([]);
  const [monthlyBudget, setMonthlyBudget] = React.useState("0");
  const [currency, setCurrency] = React.useState("USD");
  const [preferredProviderId, setPreferredProviderId] = React.useState<string>("none");
  const [configStatus, setConfigStatus] = React.useState<AudienceConfigStatus>("configured");
  const [isEnabled, setIsEnabled] = React.useState(true);
  const [targetingNotes, setTargetingNotes] = React.useState("");

  function openEdit(mode: AudienceMode) {
    const existing = mode === "sri_lanka" ? lkAudience : foreignAudience;
    setEditingMode(mode);
    setName(
      existing?.name ??
        (mode === "sri_lanka" ? "Sri Lanka Audience" : "Foreign Audience")
    );
    setRegionLabel(
      existing?.region_label ??
        (mode === "sri_lanka" ? "Sri Lanka (Nationwide)" : "International Markets")
    );
    setSelectedCountries(
      mode === "sri_lanka"
        ? ["LK"]
        : existing?.country_codes?.length
        ? existing.country_codes
        : ["US", "GB", "AU"]
    );
    setMonthlyBudget(String(existing?.monthly_budget ?? 0));
    setCurrency(existing?.currency ?? (mode === "sri_lanka" ? "LKR" : "USD"));
    setPreferredProviderId(existing?.preferred_provider_id ?? "none");
    setConfigStatus(existing?.configuration_status ?? "configured");
    setIsEnabled(existing?.is_enabled ?? true);
    setTargetingNotes(existing?.targeting_notes ?? "");
  }

  function toggleCountry(code: string) {
    setSelectedCountries((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMode) return;
    setSaving(true);
    try {
      const res = await upsertAudienceAction({
        mode: editingMode,
        name,
        country_codes: editingMode === "sri_lanka" ? ["LK"] : selectedCountries,
        region_label: regionLabel || null,
        monthly_budget: Number(monthlyBudget) || 0,
        currency,
        preferred_provider_id:
          preferredProviderId === "none" ? null : preferredProviderId,
        is_enabled: isEnabled,
        configuration_status: configStatus,
        targeting_notes: targetingNotes || null,
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success(
        `${editingMode === "sri_lanka" ? "Sri Lanka" : "Foreign"} audience saved independently.`
      );
      setEditingMode(null);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(mode: AudienceMode, checked: boolean) {
    const existing = mode === "sri_lanka" ? lkAudience : foreignAudience;
    if (!existing) {
      openEdit(mode);
      return;
    }
    const res = await toggleAudienceEnabledAction(mode, checked);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      `${mode === "sri_lanka" ? "Sri Lanka" : "Foreign"} audience ${
        checked ? "enabled" : "paused"
      }.`
    );
    router.refresh();
  }

  async function handleInitDefaults() {
    setSaving(true);
    try {
      const res = await initializeDefaultAudiencesAction();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Initialized Sri Lanka & Foreign audience configurations.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const cards: {
    mode: AudienceMode;
    title: string;
    subtitle: string;
    record: AudienceRecord | null;
    icon: typeof MapPin;
  }[] = [
    {
      mode: "sri_lanka",
      title: lkAudience?.name ?? "Sri Lanka Audience",
      subtitle: lkAudience?.region_label ?? "Country Code: LK • Local Market",
      record: lkAudience,
      icon: MapPin,
    },
    {
      mode: "foreign",
      title: foreignAudience?.name ?? "Foreign Audience",
      subtitle:
        foreignAudience?.region_label ?? "Selectable International Markets",
      record: foreignAudience,
      icon: Globe2,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
            Audiences
          </h1>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Configure Sri Lanka (LK) and Foreign target markets independently. Both modes can run simultaneously.
          </p>
        </div>
        {audiences.length < 2 ? (
          <Button variant="outline" size="sm" onClick={handleInitDefaults} disabled={saving}>
            Initialize Default Audiences
          </Button>
        ) : null}
      </div>

      {/* Isolation guarantee notice */}
      <div className="flex items-center gap-2.5 rounded-[10px] border border-[#E5E7EB] bg-white px-4 py-3 text-xs text-[#475569]">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#635BFF]" />
        <span>
          <strong>Independent Configuration Guarantee:</strong> Sri Lanka and Foreign audiences are stored as isolated records keyed by mode. Editing one never modifies the other&apos;s budgets, countries, or provider preferences.
        </span>
      </div>

      {/* Two Elegant Audience Cards */}
      <div className="grid gap-5 lg:grid-cols-2">
        {cards.map(({ mode, title, subtitle, record, icon: Icon }) => {
          const status = record?.configuration_status ?? "draft";
          const statusVariant =
            status === "configured"
              ? "success"
              : status === "paused"
              ? "warning"
              : "secondary";

          return (
            <Card key={mode} className="flex flex-col justify-between">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#635BFF]/10 text-[#635BFF]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <CardTitle>{title}</CardTitle>
                      <CardDescription className="mt-0.5">
                        {subtitle}
                      </CardDescription>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge variant={statusVariant}>{status}</Badge>
                    <Switch
                      checked={record?.is_enabled ?? false}
                      onCheckedChange={(checked) => handleToggle(mode, checked)}
                      aria-label={`Toggle ${title}`}
                    />
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-[10px] border border-[#F1F5F9] bg-[#F8FAFC] p-3">
                    <p className="text-[11px] text-[#64748B]">Budget Allocation</p>
                    <p className="mt-1 text-base font-semibold text-[#111827] tabular-nums">
                      {record
                        ? formatCurrency(record.monthly_budget, record.currency)
                        : "Not set"}
                    </p>
                  </div>
                  <div className="rounded-[10px] border border-[#F1F5F9] bg-[#F8FAFC] p-3">
                    <p className="text-[11px] text-[#64748B]">Active Campaigns</p>
                    <p className="mt-1 text-base font-semibold text-[#111827] tabular-nums">
                      {record?.active_campaigns_count ?? 0}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B]">Target Countries</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      {(record?.country_codes?.length
                        ? record.country_codes
                        : mode === "sri_lanka"
                        ? ["LK"]
                        : []
                      ).map((code) => (
                        <Badge key={code} variant="outline" className="font-mono">
                          {code}
                        </Badge>
                      ))}
                      {mode === "foreign" && !record?.country_codes?.length ? (
                        <span className="text-[#94A3B8]">None selected</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B]">Preferred Provider</span>
                    <span className="font-medium text-[#111827]">
                      {record?.preferred_provider_name ?? "Manual per campaign"}
                    </span>
                  </div>
                </div>

                {record?.targeting_notes ? (
                  <p className="rounded-[8px] border border-[#F1F5F9] bg-[#F8FAFC] p-2.5 text-xs text-[#475569]">
                    {record.targeting_notes}
                  </p>
                ) : null}

                <div className="pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => openEdit(mode)}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Configure {mode === "sri_lanka" ? "Sri Lanka" : "Foreign"} Settings
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Independent Audience Edit Dialog */}
      <Dialog
        open={Boolean(editingMode)}
        onOpenChange={(open) => !open && setEditingMode(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingMode === "sri_lanka"
                ? "Configure Sri Lanka Audience (LK)"
                : "Configure Foreign Audience"}
            </DialogTitle>
            <DialogDescription>
              Changes apply strictly to this audience mode and will not affect other audience configurations.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="aud-name">Audience Name</Label>
                <Input
                  id="aud-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="aud-region">Region Label</Label>
                <Input
                  id="aud-region"
                  value={regionLabel}
                  onChange={(e) => setRegionLabel(e.target.value)}
                />
              </div>
            </div>

            {editingMode === "foreign" ? (
              <div className="space-y-1.5">
                <Label>Selectable Target Countries</Label>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {FOREIGN_COUNTRY_OPTIONS.map((c) => {
                    const active = selectedCountries.includes(c.code);
                    return (
                      <button
                        type="button"
                        key={c.code}
                        onClick={() => toggleCountry(c.code)}
                        className={`flex items-center justify-between rounded-[8px] border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                          active
                            ? "border-[#635BFF] bg-[#635BFF]/10 font-medium text-[#635BFF]"
                            : "border-[#E5E7EB] bg-white text-[#475569] hover:bg-[#F8FAFC]"
                        }`}
                      >
                        <span className="truncate">{c.name}</span>
                        {active ? <Check className="h-3 w-3 shrink-0" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-[9px] border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-xs text-[#475569]">
                Target Country locked to <strong>LK (Sri Lanka)</strong>.
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="aud-budget">Monthly Budget Allocation</Label>
                <Input
                  id="aud-budget"
                  type="number"
                  step="0.01"
                  min="0"
                  value={monthlyBudget}
                  onChange={(e) => setMonthlyBudget(e.target.value)}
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

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Preferred Provider</Label>
                <Select
                  value={preferredProviderId}
                  onValueChange={setPreferredProviderId}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Manual per campaign</SelectItem>
                    {providers.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Configuration Status</Label>
                <Select
                  value={configStatus}
                  onValueChange={(v) =>
                    setConfigStatus(v as AudienceConfigStatus)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="configured">Configured</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="aud-notes">Targeting & Compliance Notes</Label>
              <Textarea
                id="aud-notes"
                value={targetingNotes}
                onChange={(e) => setTargetingNotes(e.target.value)}
                placeholder="Language preferences, time zones, or approved channel guidelines..."
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingMode(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Save Audience
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
