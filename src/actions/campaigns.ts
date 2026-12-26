"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedOwner } from "@/lib/supabase/server";
import type { CampaignStatus } from "@/types/database";
import { logActivity } from "./activity";

const CampaignIdSchema = z.string().uuid("Invalid campaign ID.");

const CampaignStatusSchema = z.enum([
  "draft",
  "scheduled",
  "active",
  "paused",
  "completed",
  "cancelled",
]);

const UpdateCampaignStatusSchema = z.object({
  campaignId: CampaignIdSchema,
  status: CampaignStatusSchema,
});

const CampaignSchema = z
  .object({
    name: z.string().trim().min(2, "Campaign name is required.").max(140),
    audience_id: z.string().uuid().optional().nullable(),
    audience_mode: z.enum(["sri_lanka", "foreign"]),
    target_country: z.string().trim().min(2, "Target country is required.").max(10),
    service_id: z.string().uuid().optional().nullable(),
    service_category: z.string().trim().min(1),
    preferred_provider_id: z.string().uuid().optional().nullable(),
    budget: z.coerce.number().min(0, "Budget must be 0 or greater."),
    currency: z.string().trim().length(3).default("USD"),
    start_date: z.string().optional().nullable(),
    end_date: z.string().optional().nullable(),
    status: CampaignStatusSchema.default("draft"),
    notes: z.string().trim().max(1000).optional().nullable(),
  })
  .superRefine((d, ctx) => {
    if (d.start_date && d.end_date && d.end_date < d.start_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "End date must be on or after start date.",
        path: ["end_date"],
      });
    }

    const country = d.target_country.trim().toUpperCase();
    if (d.audience_mode === "sri_lanka" && country !== "LK") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Sri Lanka audience campaigns must target country code LK.",
        path: ["target_country"],
      });
    }

    if (d.audience_mode === "foreign" && country === "LK") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Foreign audience campaigns cannot target LK.",
        path: ["target_country"],
      });
    }
  });

function formatCampaignDbError(
  error: { code?: string; message?: string } | null | undefined,
  context: "create" | "update" | "status" | "delete"
): string {
  const code = error?.code;

  if (code === "40P01") {
    return "A concurrent financial update was in progress. No changes were saved—please try again.";
  }

  if (code === "22023") {
    if (context === "update") {
      return "Cannot change campaign currency because linked financial transactions exist. Create a new campaign to use a different currency.";
    }
    return "Invalid campaign financial value. Please verify your inputs and try again.";
  }

  if (code === "23503") {
    if (context === "delete") {
      return "Cannot delete this campaign because linked financial transactions exist. Mark the campaign as cancelled or completed instead to preserve financial history.";
    }
    return "One of the selected references (audience, service, or provider) no longer exists.";
  }

  if (code === "PGRST116") {
    return "Campaign not found or access denied.";
  }

  if (context === "create") return "Failed to create campaign. Please try again.";
  if (context === "update") return "Failed to update campaign. Please try again.";
  if (context === "status") return "Failed to update campaign status. Please try again.";
  return "Failed to delete campaign. Please try again.";
}

export async function createCampaignAction(input: z.infer<typeof CampaignSchema>) {
  const parsed = CampaignSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid campaign data." };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  const { data, error } = await supabase
    .from("campaigns")
    .insert({
      owner_id: user.id,
      name: parsed.data.name,
      audience_id: parsed.data.audience_id || null,
      audience_mode: parsed.data.audience_mode,
      target_country: parsed.data.target_country.toUpperCase(),
      service_id: parsed.data.service_id || null,
      service_category: parsed.data.service_category,
      preferred_provider_id: parsed.data.preferred_provider_id || null,
      budget: parsed.data.budget,
      spent_amount: 0,
      currency: parsed.data.currency.toUpperCase(),
      start_date: parsed.data.start_date || null,
      end_date: parsed.data.end_date || null,
      status: parsed.data.status,
      notes: parsed.data.notes || null,
    })
    .select("id, name")
    .single();

  if (error || !data) {
    return { ok: false as const, error: formatCampaignDbError(error, "create") };
  }

  await logActivity(supabase, user.id, {
    entityType: "campaign",
    entityId: data.id,
    action: "campaign_created",
    severity: "success",
    message: `Created campaign "${data.name}" (${parsed.data.target_country.toUpperCase()}).`,
  });

  revalidatePath("/");
  revalidatePath("/campaigns");
  revalidatePath("/audiences");
  return { ok: true as const, id: data.id };
}

export async function updateCampaignAction(
  campaignId: string,
  input: z.infer<typeof CampaignSchema>
) {
  const parsedId = CampaignIdSchema.safeParse(campaignId);
  if (!parsedId.success) {
    return { ok: false as const, error: parsedId.error.issues[0]?.message ?? "Invalid campaign ID." };
  }

  const parsed = CampaignSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid campaign data." };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  const normalizedNextCurrency = parsed.data.currency.trim().toUpperCase();

  const { data: existing, error: existingError } = await supabase
    .from("campaigns")
    .select("id, currency")
    .eq("id", parsedId.data)
    .eq("owner_id", user.id)
    .single();

  if (existingError || !existing) {
    return { ok: false as const, error: formatCampaignDbError(existingError, "update") };
  }

  const currentCurrency = (existing.currency ?? "").trim().toUpperCase();
  if (currentCurrency !== normalizedNextCurrency) {
    const { data: linkedTx, error: txCheckError } = await supabase
      .from("transactions")
      .select("id")
      .eq("owner_id", user.id)
      .eq("campaign_id", parsedId.data)
      .limit(1);

    if (txCheckError) {
      return {
        ok: false as const,
        error: "Unable to verify linked financial transactions before changing currency. Please try again.",
      };
    }

    if (linkedTx && linkedTx.length > 0) {
      return {
        ok: false as const,
        error: `Cannot change campaign currency from ${currentCurrency} to ${normalizedNextCurrency} because linked financial transactions exist. Create a new campaign to use a different currency.`,
      };
    }
  }

  const { error } = await supabase
    .from("campaigns")
    .update({
      name: parsed.data.name,
      audience_id: parsed.data.audience_id || null,
      audience_mode: parsed.data.audience_mode,
      target_country: parsed.data.target_country.toUpperCase(),
      service_id: parsed.data.service_id || null,
      service_category: parsed.data.service_category,
      preferred_provider_id: parsed.data.preferred_provider_id || null,
      budget: parsed.data.budget,
      currency: normalizedNextCurrency,
      start_date: parsed.data.start_date || null,
      end_date: parsed.data.end_date || null,
      status: parsed.data.status,
      notes: parsed.data.notes || null,
    })
    .eq("id", parsedId.data)
    .eq("owner_id", user.id);

  if (error) {
    return { ok: false as const, error: formatCampaignDbError(error, "update") };
  }

  await logActivity(supabase, user.id, {
    entityType: "campaign",
    entityId: parsedId.data,
    action: "campaign_updated",
    severity: "info",
    message: `Updated campaign "${parsed.data.name}".`,
  });

  revalidatePath("/");
  revalidatePath("/campaigns");
  revalidatePath(`/campaigns/${parsedId.data}`);
  return { ok: true as const };
}

export async function updateCampaignStatusAction(
  campaignId: string,
  status: CampaignStatus
) {
  const parsed = UpdateCampaignStatusSchema.safeParse({ campaignId, status });
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid campaign status update.",
    };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  const { data, error } = await supabase
    .from("campaigns")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.campaignId)
    .eq("owner_id", user.id)
    .select("id, name")
    .single();

  if (error || !data) {
    return { ok: false as const, error: formatCampaignDbError(error, "status") };
  }

  await logActivity(supabase, user.id, {
    entityType: "campaign",
    entityId: parsed.data.campaignId,
    action: "campaign_status_changed",
    severity: parsed.data.status === "cancelled" ? "warning" : "info",
    message: `Changed status of "${data.name}" to ${parsed.data.status}.`,
  });

  revalidatePath("/");
  revalidatePath("/campaigns");
  revalidatePath(`/campaigns/${parsed.data.campaignId}`);
  return { ok: true as const };
}

export async function deleteCampaignAction(campaignId: string) {
  const parsedId = CampaignIdSchema.safeParse(campaignId);
  if (!parsedId.success) {
    return { ok: false as const, error: parsedId.error.issues[0]?.message ?? "Invalid campaign ID." };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { ok: false as const, error: "Unauthorized or Supabase not configured." };
  }

  const { data: linkedTx, error: txCheckError } = await supabase
    .from("transactions")
    .select("id")
    .eq("owner_id", user.id)
    .eq("campaign_id", parsedId.data)
    .limit(1);

  if (txCheckError) {
    return {
      ok: false as const,
      error: "Unable to verify linked financial transactions before deleting this campaign. Please try again.",
    };
  }

  if (linkedTx && linkedTx.length > 0) {
    return {
      ok: false as const,
      error:
        "Cannot delete this campaign because linked financial transactions exist. Mark the campaign as cancelled or completed instead to preserve financial history.",
    };
  }

  const { data, error } = await supabase
    .from("campaigns")
    .delete()
    .eq("id", parsedId.data)
    .eq("owner_id", user.id)
    .select("id, name")
    .single();

  if (error) {
    return { ok: false as const, error: formatCampaignDbError(error, "delete") };
  }

  await logActivity(supabase, user.id, {
    entityType: "campaign",
    entityId: parsedId.data,
    action: "campaign_deleted",
    severity: "warning",
    message: `Deleted campaign "${data?.name ?? parsedId.data}".`,
  });

  revalidatePath("/");
  revalidatePath("/campaigns");
  return { ok: true as const };
}
