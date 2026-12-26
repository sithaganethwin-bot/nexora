"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedOwner } from "@/lib/supabase/server";
import { logActivity } from "./activity";

const AudienceSchema = z.object({
  mode: z.enum(["sri_lanka", "foreign"]),
  name: z.string().trim().min(2).max(80),
  country_codes: z.array(z.string().trim().length(2)).min(1, "Select at least one country."),
  region_label: z.string().trim().max(120).optional().nullable(),
  monthly_budget: z.coerce.number().min(0, "Budget cannot be negative."),
  currency: z.string().trim().length(3).default("USD"),
  preferred_provider_id: z.string().uuid().optional().nullable(),
  is_enabled: z.boolean().default(true),
  configuration_status: z.enum(["configured", "draft", "paused"]).default("configured"),
  targeting_notes: z.string().trim().max(500).optional().nullable(),
});

/**
 * Strictly upserts a single audience mode ('sri_lanka' OR 'foreign')
 * using the unique (owner_id, mode) constraint so editing one audience
 * can NEVER overwrite the other audience's configuration.
 */
export async function upsertAudienceAction(input: z.infer<typeof AudienceSchema>) {
  const parsed = AudienceSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid audience settings." };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  // Enforce LK country code for Sri Lanka mode
  const countryCodes =
    parsed.data.mode === "sri_lanka"
      ? ["LK"]
      : Array.from(new Set(parsed.data.country_codes.map((c) => c.toUpperCase()))).filter(
          (c) => c !== "LK"
        );

  if (countryCodes.length === 0) {
    return { ok: false as const, error: "Select at least one foreign target country." };
  }

  const { data, error } = await supabase
    .from("audiences")
    .upsert(
      {
        owner_id: user.id,
        mode: parsed.data.mode,
        name: parsed.data.name,
        country_codes: countryCodes,
        region_label: parsed.data.region_label || null,
        monthly_budget: parsed.data.monthly_budget,
        currency: parsed.data.currency.toUpperCase(),
        preferred_provider_id: parsed.data.preferred_provider_id || null,
        is_enabled: parsed.data.is_enabled,
        configuration_status: parsed.data.configuration_status,
        targeting_notes: parsed.data.targeting_notes || null,
      },
      { onConflict: "owner_id,mode" }
    )
    .select("id, name, mode")
    .single();

  if (error || !data) {
    return { ok: false as const, error: error?.message ?? "Failed to save audience." };
  }

  await logActivity(supabase, user.id, {
    entityType: "audience",
    entityId: data.id,
    action: "audience_updated",
    severity: "success",
    message: `Updated ${data.mode === "sri_lanka" ? "Sri Lanka (LK)" : "Foreign"} audience configuration.`,
  });

  revalidatePath("/");
  revalidatePath("/audiences");
  revalidatePath("/campaigns");
  return { ok: true as const, id: data.id };
}

export async function toggleAudienceEnabledAction(
  mode: "sri_lanka" | "foreign",
  isEnabled: boolean
) {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  const { error } = await supabase
    .from("audiences")
    .update({
      is_enabled: isEnabled,
      configuration_status: isEnabled ? "configured" : "paused",
    })
    .eq("owner_id", user.id)
    .eq("mode", mode);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  await logActivity(supabase, user.id, {
    entityType: "audience",
    action: isEnabled ? "audience_enabled" : "audience_paused",
    severity: "info",
    message: `${isEnabled ? "Enabled" : "Paused"} ${mode === "sri_lanka" ? "Sri Lanka" : "Foreign"} audience mode.`,
  });

  revalidatePath("/audiences");
  revalidatePath("/campaigns");
  return { ok: true as const };
}

export async function initializeDefaultAudiencesAction() {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  const defaults = [
    {
      owner_id: user.id,
      mode: "sri_lanka",
      name: "Sri Lanka Audience",
      country_codes: ["LK"],
      region_label: "Sri Lanka (Nationwide)",
      monthly_budget: 0,
      currency: "LKR",
      is_enabled: true,
      configuration_status: "draft",
    },
    {
      owner_id: user.id,
      mode: "foreign",
      name: "Foreign Audience",
      country_codes: ["US", "GB", "AU"],
      region_label: "International Markets",
      monthly_budget: 0,
      currency: "USD",
      is_enabled: true,
      configuration_status: "draft",
    },
  ];

  const { error } = await supabase
    .from("audiences")
    .upsert(defaults, { onConflict: "owner_id,mode", ignoreDuplicates: true });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath("/audiences");
  revalidatePath("/campaigns");
  return { ok: true as const };
}
