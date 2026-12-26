"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Edit3,
  Layers,
  Link2,
  Loader2,
  Plus,
  Scale,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  CURRENCY_OPTIONS,
  SERVICE_CATEGORIES,
  type AudienceScope,
  type AvailabilityStatus,
  type ProviderRecord,
  type ProviderServiceRecord,
  type ServiceCategory,
  type ServiceRecord,
} from "@/types/database";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";
import {
  createServiceAction,
  deleteProviderServiceMappingAction,
  deleteServiceAction,
  toggleServiceEnabledAction,
  upsertProviderServiceMappingAction,
  updateServiceAction,
} from "@/actions/services";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

interface ServicesClientProps {
  services: ServiceRecord[];
  mappings: ProviderServiceRecord[];
  providers: ProviderRecord[];
}

function categoryLabel(cat: string) {
  return SERVICE_CATEGORIES.find((c) => c.value === cat)?.label ?? cat;
}

export function ServicesClient({
  services,
  mappings,
  providers,
}: ServicesClientProps) {
  const router = useRouter();
  const [serviceDialogOpen, setServiceDialogOpen] = React.useState(false);
  const [mappingDialogOpen, setMappingDialogOpen] = React.useState(false);
  const [editingService, setEditingService] = React.useState<ServiceRecord | null>(null);
  const [deleteServiceTarget, setDeleteServiceTarget] = React.useState<ServiceRecord | null>(null);
  const [deleteMappingTarget, setDeleteMappingTarget] = React.useState<ProviderServiceRecord | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  // Filters for Cost Comparison
  const [compareServiceId, setCompareServiceId] = React.useState<string>("all");
  const [compareAudience, setCompareAudience] = React.useState<string>("all");

  // Service Form State
  const [svcName, setSvcName] = React.useState("");
  const [svcCategory, setSvcCategory] = React.useState<ServiceCategory>("social_ads");
  const [svcDesc, setSvcDesc] = React.useState("");
  const [svcAudience, setSvcAudience] = React.useState<AudienceScope>("both");
  const [svcUnit, setSvcUnit] = React.useState("per campaign");

  // Provider Mapping Form State
  const [mapServiceId, setMapServiceId] = React.useState("");
  const [mapProviderId, setMapProviderId] = React.useState("");
  const [mapExtId, setMapExtId] = React.useState("");
  const [mapProviderSvcName, setMapProviderSvcName] = React.useState("");
  const [mapScope, setMapScope] = React.useState<AudienceScope>("both");
  const [mapCost, setMapCost] = React.useState("0");
  const [mapCurrency, setMapCurrency] = React.useState("USD");
  const [mapAvailability, setMapAvailability] =
    React.useState<AvailabilityStatus>("available");

  function openNewService() {
    setEditingService(null);
    setSvcName("");
    setSvcCategory("social_ads");
    setSvcDesc("");
    setSvcAudience("both");
    setSvcUnit("per campaign");
    setServiceDialogOpen(true);
  }

  function openEditService(s: ServiceRecord) {
    setEditingService(s);
    setSvcName(s.name);
    setSvcCategory(s.category);
    setSvcDesc(s.description ?? "");
    setSvcAudience(s.audience_availability);
    setSvcUnit(s.unit_label);
    setServiceDialogOpen(true);
  }

  function openNewMapping(defaultServiceId?: string) {
    setMapServiceId(defaultServiceId ?? services[0]?.id ?? "");
    setMapProviderId(providers[0]?.id ?? "");
    setMapExtId("");
    setMapProviderSvcName("");
    setMapScope("both");
    setMapCost("0");
    setMapCurrency("USD");
    setMapAvailability("available");
    setMappingDialogOpen(true);
  }

  async function handleSaveService(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: svcName,
        category: svcCategory,
        description: svcDesc || null,
        audience_availability: svcAudience,
        unit_label: svcUnit,
        is_enabled: editingService ? editingService.is_enabled : true,
      };
      const res = editingService
        ? await updateServiceAction(editingService.id, payload)
        : await createServiceAction(payload);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(editingService ? "Service updated" : "Service created");
      setServiceDialogOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveMapping(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await upsertProviderServiceMappingAction({
        provider_id: mapProviderId,
        service_id: mapServiceId,
        external_service_id: mapExtId || null,
        provider_service_name: mapProviderSvcName || null,
        audience_scope: mapScope,
        quoted_cost: Number(mapCost) || 0,
        currency: mapCurrency,
        availability_status: mapAvailability,
        is_enabled: true,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Provider pricing quote saved");
      setMappingDialogOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleService(s: ServiceRecord, checked: boolean) {
    const res = await toggleServiceEnabledAction(s.id, checked);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    router.refresh();
  }

  async function confirmDeleteService() {
    if (!deleteServiceTarget) return;
    setDeleting(true);
    try {
      const res = await deleteServiceAction(deleteServiceTarget.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Deleted service "${deleteServiceTarget.name}"`);
      setDeleteServiceTarget(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  async function confirmDeleteMapping() {
    if (!deleteMappingTarget) return;
    setDeleting(true);
    try {
      const res = await deleteProviderServiceMappingAction(deleteMappingTarget.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Provider pricing quote removed");
      setDeleteMappingTarget(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  const filteredMappings = React.useMemo(() => {
    return mappings.filter((m) => {
      if (compareServiceId !== "all" && m.service_id !== compareServiceId) {
        return false;
      }
      if (
        compareAudience !== "all" &&
        m.audience_scope !== "both" &&
        m.audience_scope !== compareAudience
      ) {
        return false;
      }
      return true;
    });
  }, [mappings, compareServiceId, compareAudience]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
            Services & Cost Comparison
          </h1>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Maintain your unified approved service catalogue separately from provider-specific quotes for transparent manual selection.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => openNewMapping()}
            disabled={services.length === 0 || providers.length === 0}
          >
            <Link2 className="h-4 w-4" />
            Add Provider Quote
          </Button>
          <Button size="sm" onClick={openNewService}>
            <Plus className="h-4 w-4" />
            Add Service
          </Button>
        </div>
      </div>

      <Tabs defaultValue="catalogue">
        <TabsList>
          <TabsTrigger value="catalogue">
            Unified Service Catalogue ({services.length})
          </TabsTrigger>
          <TabsTrigger value="comparison">
            Provider Cost Comparison ({mappings.length})
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Unified Service Catalogue */}
        <TabsContent value="catalogue">
          <Card>
            <CardHeader>
              <CardTitle>Approved Advertising Services</CardTitle>
              <CardDescription>
                Internal service definitions decoupled from external provider SKUs.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {services.length === 0 ? (
                <EmptyState
                  icon={Layers}
                  title="No services in catalogue"
                  description="Add legitimate advertising and promotional services (e.g., Paid Search, Paid Social Ads, Sponsored Content) to map across your providers."
                  action={
                    <Button size="sm" onClick={openNewService}>
                      <Plus className="h-4 w-4" />
                      Create First Service
                    </Button>
                  }
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Service</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Audience Scope</TableHead>
                      <TableHead>Mapped Providers</TableHead>
                      <TableHead>Enabled</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {services.map((svc) => {
                      const mappedCount = mappings.filter(
                        (m) => m.service_id === svc.id
                      ).length;
                      return (
                        <TableRow key={svc.id}>
                          <TableCell>
                            <p className="font-medium text-[#111827]">{svc.name}</p>
                            {svc.description ? (
                              <p className="mt-0.5 line-clamp-1 text-xs text-[#64748B]">
                                {svc.description}
                              </p>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary">
                              {categoryLabel(svc.category)}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="capitalize">
                              {svc.audience_availability.replace("_", " ")}
                            </Badge>
                          </TableCell>
                          <TableCell className="tabular-nums text-xs text-[#475569]">
                            {mappedCount} provider{mappedCount === 1 ? "" : "s"}
                          </TableCell>
                          <TableCell>
                            <Switch
                              checked={svc.is_enabled}
                              onCheckedChange={(c) => handleToggleService(svc, c)}
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openNewMapping(svc.id)}
                                disabled={providers.length === 0}
                              >
                                Map Quote
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => openEditService(svc)}
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-[#EF4444]"
                                onClick={() => setDeleteServiceTarget(svc)}
                                aria-label={`Delete ${svc.name}`}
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
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Provider Configuration & Cost Comparison */}
        <TabsContent value="comparison">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Transparent Provider Cost Comparison</CardTitle>
                <CardDescription>
                  Compare quoted pricing, availability, and API health across providers for manual campaign selection.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={compareServiceId} onValueChange={setCompareServiceId}>
                  <SelectTrigger className="w-[180px] text-xs">
                    <SelectValue placeholder="All services" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Services</SelectItem>
                    {services.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={compareAudience} onValueChange={setCompareAudience}>
                  <SelectTrigger className="w-[140px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Audiences</SelectItem>
                    <SelectItem value="sri_lanka">Sri Lanka (LK)</SelectItem>
                    <SelectItem value="foreign">Foreign</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              {filteredMappings.length === 0 ? (
                <EmptyState
                  icon={Scale}
                  title="No provider quotes mapped yet"
                  description="Map services to your configured providers with quoted costs to compare pricing and connection health side by side."
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openNewMapping()}
                      disabled={services.length === 0 || providers.length === 0}
                    >
                      <Link2 className="h-4 w-4" />
                      Add Provider Quote
                    </Button>
                  }
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Service</TableHead>
                      <TableHead>Provider</TableHead>
                      <TableHead>Audience</TableHead>
                      <TableHead>Quoted Cost</TableHead>
                      <TableHead>Availability</TableHead>
                      <TableHead>API Health</TableHead>
                      <TableHead>Last Verified</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredMappings.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell>
                          <p className="font-medium text-[#111827]">
                            {m.service?.name ?? "Service"}
                          </p>
                          {m.provider_service_name ? (
                            <p className="text-[11px] text-[#64748B]">
                              SKU: {m.provider_service_name}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell className="font-medium">
                          {m.provider?.name ?? "Provider"}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="capitalize">
                            {m.audience_scope.replace("_", " ")}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-semibold tabular-nums">
                          {formatCurrency(m.quoted_cost, m.currency)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              m.availability_status === "available"
                                ? "success"
                                : m.availability_status === "limited"
                                ? "warning"
                                : "danger"
                            }
                          >
                            {m.availability_status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              m.provider?.health_status === "healthy"
                                ? "success"
                                : m.provider?.health_status === "down"
                                ? "danger"
                                : "secondary"
                            }
                          >
                            {m.provider?.health_status ?? "unknown"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-[#64748B]">
                          {formatRelativeTime(m.last_synced_at)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button asChild variant="outline" size="sm">
                              <Link
                                href={`/campaigns?provider=${m.provider_id}&service=${m.service_id}`}
                              >
                                Select
                                <ArrowRight className="h-3 w-3" />
                              </Link>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="text-[#EF4444]"
                              onClick={() => setDeleteMappingTarget(m)}
                              aria-label={`Delete quote for ${m.service?.name ?? "service"}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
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

      {/* Add/Edit Service Dialog */}
      <Dialog open={serviceDialogOpen} onOpenChange={setServiceDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingService ? "Edit Service" : "Create Approved Service"}
            </DialogTitle>
            <DialogDescription>
              Define a legitimate campaign service in your unified catalogue.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveService} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="svc-name">Service Name</Label>
              <Input
                id="svc-name"
                value={svcName}
                onChange={(e) => setSvcName(e.target.value)}
                placeholder="e.g., Meta Conversion Campaign Management"
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={svcCategory}
                  onValueChange={(v) => setSvcCategory(v as ServiceCategory)}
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
                <Label>Audience Availability</Label>
                <Select
                  value={svcAudience}
                  onValueChange={(v) => setSvcAudience(v as AudienceScope)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="both">Both (Sri Lanka & Foreign)</SelectItem>
                    <SelectItem value="sri_lanka">Sri Lanka Only (LK)</SelectItem>
                    <SelectItem value="foreign">Foreign Only</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="svc-unit">Pricing Unit</Label>
              <Input
                id="svc-unit"
                value={svcUnit}
                onChange={(e) => setSvcUnit(e.target.value)}
                placeholder="per campaign / per CPM / monthly retainer"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="svc-desc">Description</Label>
              <Textarea
                id="svc-desc"
                value={svcDesc}
                onChange={(e) => setSvcDesc(e.target.value)}
                placeholder="Scope, approved channels, and compliance details..."
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setServiceDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {editingService ? "Save Service" : "Create Service"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Map Provider Service Quote Dialog */}
      <Dialog open={mappingDialogOpen} onOpenChange={setMappingDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Map Provider Service Quote</DialogTitle>
            <DialogDescription>
              Record a provider-specific cost quote for transparent comparison.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveMapping} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Unified Service</Label>
                <Select value={mapServiceId} onValueChange={setMapServiceId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select service" />
                  </SelectTrigger>
                  <SelectContent>
                    {services.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Provider</Label>
                <Select value={mapProviderId} onValueChange={setMapProviderId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select provider" />
                  </SelectTrigger>
                  <SelectContent>
                    {providers.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="map-cost">Quoted Cost</Label>
                <Input
                  id="map-cost"
                  type="number"
                  step="0.01"
                  min="0"
                  value={mapCost}
                  onChange={(e) => setMapCost(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Currency</Label>
                <Select value={mapCurrency} onValueChange={setMapCurrency}>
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
                <Label>Audience Scope</Label>
                <Select
                  value={mapScope}
                  onValueChange={(v) => setMapScope(v as AudienceScope)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="both">Both</SelectItem>
                    <SelectItem value="sri_lanka">Sri Lanka (LK)</SelectItem>
                    <SelectItem value="foreign">Foreign</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Availability</Label>
                <Select
                  value={mapAvailability}
                  onValueChange={(v) =>
                    setMapAvailability(v as AvailabilityStatus)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="available">Available</SelectItem>
                    <SelectItem value="limited">Limited</SelectItem>
                    <SelectItem value="unavailable">Unavailable</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="map-ext">External Service ID (optional)</Label>
                <Input
                  id="map-ext"
                  value={mapExtId}
                  onChange={(e) => setMapExtId(e.target.value)}
                  placeholder="e.g., SKU-104"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="map-psname">Provider SKU Label (optional)</Label>
                <Input
                  id="map-psname"
                  value={mapProviderSvcName}
                  onChange={(e) => setMapProviderSvcName(e.target.value)}
                  placeholder="Provider display name"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMappingDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Save Quote
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Service Confirmation */}
      <AlertDialog
        open={Boolean(deleteServiceTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteServiceTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete service?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove{" "}
              <strong>{deleteServiceTarget?.name}</strong> (
              {deleteServiceTarget
                ? categoryLabel(deleteServiceTarget.category)
                : ""}
              ) and any associated provider pricing quotes. Existing campaign
              records will remain intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmDeleteService();
              }}
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete Service"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Provider-Service Mapping Confirmation */}
      <AlertDialog
        open={Boolean(deleteMappingTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteMappingTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete provider pricing quote?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove the quote for{" "}
              <strong>{deleteMappingTarget?.service?.name ?? "this service"}</strong>{" "}
              from{" "}
              <strong>{deleteMappingTarget?.provider?.name ?? "this provider"}</strong>{" "}
              (
              {deleteMappingTarget
                ? formatCurrency(
                    deleteMappingTarget.quoted_cost,
                    deleteMappingTarget.currency
                  )
                : ""}
              ). The service itself will remain in your catalogue.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmDeleteMapping();
              }}
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete Quote"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
