"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedOwner } from "@/lib/supabase/server";
import { logActivity } from "./activity";

const ServiceSchema = z.object({
  name: z.string().trim().min(2, "Service name is required.").max(120),
  category: z.enum([
    "paid_search",
    "social_ads",
    "display_programmatic",
    "sponsored_content",
    "video_advertising",
    "analytics_attribution",
    "other",
  ]),
  description: z.string().trim().max(600).optional().nullable(),
  audience_availability: z.enum(["sri_lanka", "foreign", "both"]).default("both"),
  unit_label: z.string().trim().min(1).max(60).default("per campaign"),
  is_enabled: z.boolean().default(true),
});

const ProviderServiceMappingSchema = z.object({
  provider_id: z.string().uuid("Select a provider."),
  service_id: z.string().uuid("Select a service."),
  external_service_id: z.string().trim().max(120).optional().nullable(),
  provider_service_name: z.string().trim().max(150).optional().nullable(),
  audience_scope: z.enum(["sri_lanka", "foreign", "both"]).default("both"),
  quoted_cost: z.coerce.number().min(0, "Quoted cost cannot be negative."),
  currency: z.string().trim().length(3).default("USD"),
  availability_status: z.enum(["available", "limited", "unavailable"]).default("available"),
  is_enabled: z.boolean().default(true),
});

export async function createServiceAction(input: z.infer<typeof ServiceSchema>) {
  const parsed = ServiceSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid service data." };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  const { data, error } = await supabase
    .from("services")
    .insert({
      owner_id: user.id,
      ...parsed.data,
      description: parsed.data.description || null,
    })
    .select("id, name")
    .single();

  if (error || !data) {
    return { ok: false as const, error: error?.message ?? "Failed to create service." };
  }

  await logActivity(supabase, user.id, {
    entityType: "service",
    entityId: data.id,
    action: "service_created",
    severity: "success",
    message: `Created approved service "${data.name}".`,
  });

  revalidatePath("/services");
  revalidatePath("/campaigns");
  return { ok: true as const, id: data.id };
}

export async function updateServiceAction(
  serviceId: string,
  input: z.infer<typeof ServiceSchema>
) {
  const parsed = ServiceSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid service data." };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  const { error } = await supabase
    .from("services")
    .update({
      ...parsed.data,
      description: parsed.data.description || null,
    })
    .eq("id", serviceId)
    .eq("owner_id", user.id);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  await logActivity(supabase, user.id, {
    entityType: "service",
    entityId: serviceId,
    action: "service_updated",
    severity: "info",
    message: `Updated service "${parsed.data.name}".`,
  });

  revalidatePath("/services");
  return { ok: true as const };
}

export async function toggleServiceEnabledAction(serviceId: string, isEnabled: boolean) {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  const { error } = await supabase
    .from("services")
    .update({ is_enabled: isEnabled })
    .eq("id", serviceId)
    .eq("owner_id", user.id);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/services");
  return { ok: true as const };
}

export async function deleteServiceAction(serviceId: string) {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  const { error } = await supabase
    .from("services")
    .delete()
    .eq("id", serviceId)
    .eq("owner_id", user.id);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/services");
  return { ok: true as const };
}

export async function upsertProviderServiceMappingAction(
  input: z.infer<typeof ProviderServiceMappingSchema>
) {
  const parsed = ProviderServiceMappingSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid provider quote." };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  const { error } = await supabase.from("provider_services").upsert(
    {
      owner_id: user.id,
      provider_id: parsed.data.provider_id,
      service_id: parsed.data.service_id,
      external_service_id: parsed.data.external_service_id || null,
      provider_service_name: parsed.data.provider_service_name || null,
      audience_scope: parsed.data.audience_scope,
      quoted_cost: parsed.data.quoted_cost,
      currency: parsed.data.currency.toUpperCase(),
      availability_status: parsed.data.availability_status,
      is_enabled: parsed.data.is_enabled,
      last_synced_at: new Date().toISOString(),
    },
    { onConflict: "provider_id,service_id,audience_scope" }
  );

  if (error) {
    return { ok: false as const, error: error.message };
  }

  await logActivity(supabase, user.id, {
    entityType: "service",
    entityId: parsed.data.service_id,
    action: "provider_service_mapped",
    severity: "info",
    message: `Updated provider pricing quote (${parsed.data.currency.toUpperCase()} ${parsed.data.quoted_cost}).`,
  });

  revalidatePath("/services");
  revalidatePath("/");
  return { ok: true as const };
}

export async function deleteProviderServiceMappingAction(mappingId: string) {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  const { error } = await supabase
    .from("provider_services")
    .delete()
    .eq("id", mappingId)
    .eq("owner_id", user.id);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/services");
  return { ok: true as const };
}
