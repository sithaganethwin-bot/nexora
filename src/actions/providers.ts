"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedOwner } from "@/lib/supabase/server";
import {
  createSecretHint,
  decryptSecret,
  encryptSecret,
  isEncryptionConfigured,
} from "@/lib/crypto";
import { getProviderAdapter } from "@/lib/providers";
import type { AdapterType } from "@/types/database";
import { logActivity } from "./activity";

const ProviderIdSchema = z.string().uuid("Invalid provider ID.");

/**
 * Provider metadata schema (intentionally excludes current_balance so
 * balances can only change via atomic transaction RPCs or verified API sync).
 */
const ProviderProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Provider name must be at least 2 characters.")
    .max(80),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(
      /^[a-z0-9-]+$/,
      "Slug must contain lowercase letters, numbers, and hyphens only."
    ),
  adapter_type: z.enum(["provider_a", "provider_b", "provider_c", "custom_http"]),
  api_base_url: z.string().trim().max(300).optional().nullable(),
  auth_header_name: z.string().trim().min(1).max(80).default("Authorization"),
  currency: z
    .string()
    .trim()
    .length(3, "Currency must be a 3-letter ISO code.")
    .transform((v) => v.toUpperCase()),
  notes: z.string().trim().max(500).optional().nullable(),
});

const CredentialsSchema = z.object({
  providerId: ProviderIdSchema,
  apiBaseUrl: z.string().trim().min(5, "API Base URL is required.").max(300),
  authHeaderName: z.string().trim().min(1).max(80).default("Authorization"),
  apiKey: z.string().trim().min(4, "API Key is required.").max(500),
  apiSecret: z.string().trim().max(500).optional().nullable(),
});

export async function createProviderAction(
  input: z.input<typeof ProviderProfileSchema>
) {
  const parsed = ProviderProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid provider data.",
    };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase) {
    return { ok: false as const, error: "Supabase is not configured." };
  }
  if (!user) {
    return { ok: false as const, error: "Unauthorized. Please sign in." };
  }

  const { data, error } = await supabase
    .from("providers")
    .insert({
      owner_id: user.id,
      name: parsed.data.name,
      slug: parsed.data.slug,
      adapter_type: parsed.data.adapter_type,
      api_base_url: parsed.data.api_base_url || null,
      auth_header_name: parsed.data.auth_header_name,
      currency: parsed.data.currency,
      current_balance: 0,
      balance_source: "manual",
      connection_status: "unconfigured",
      health_status: "unknown",
      notes: parsed.data.notes || null,
    })
    .select("id, name")
    .single();

  if (error) {
    return { ok: false as const, error: error.message };
  }

  await logActivity(supabase, user.id, {
    entityType: "provider",
    entityId: data.id,
    action: "provider_created",
    severity: "success",
    message: `Added provider "${data.name}".`,
  });

  revalidatePath("/");
  revalidatePath("/providers");
  revalidatePath("/api-configuration");
  return { ok: true as const, id: data.id };
}

export async function updateProviderAction(
  providerId: string,
  input: z.input<typeof ProviderProfileSchema>
) {
  const idParsed = ProviderIdSchema.safeParse(providerId);
  if (!idParsed.success) {
    return { ok: false as const, error: "Invalid provider ID." };
  }

  const parsed = ProviderProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid provider data.",
    };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return {
      ok: false as const,
      error: "Unauthorized or Supabase not configured.",
    };
  }

  // Fetch current currency to enforce currency immutability when linked transactions exist
  const { data: existingProvider, error: fetchError } = await supabase
    .from("providers")
    .select("id, currency")
    .eq("id", idParsed.data)
    .eq("owner_id", user.id)
    .single();

  if (fetchError || !existingProvider) {
    return { ok: false as const, error: "Provider not found." };
  }

  if (existingProvider.currency.toUpperCase() !== parsed.data.currency) {
    const { data: linkedTx, error: txCheckError } = await supabase
      .from("transactions")
      .select("id")
      .eq("provider_id", idParsed.data)
      .eq("owner_id", user.id)
      .limit(1);

    if (txCheckError) {
      return {
        ok: false as const,
        error: "Unable to verify linked transactions before changing currency.",
      };
    }

    if (linkedTx && linkedTx.length > 0) {
      return {
        ok: false as const,
        error:
          "Cannot change provider currency because linked financial transactions already exist. Create a new provider for a different currency instead.",
      };
    }
  }

  // Note: current_balance and balance_source are intentionally NOT modified here.
  const { error } = await supabase
    .from("providers")
    .update({
      name: parsed.data.name,
      slug: parsed.data.slug,
      adapter_type: parsed.data.adapter_type,
      api_base_url: parsed.data.api_base_url || null,
      auth_header_name: parsed.data.auth_header_name,
      currency: parsed.data.currency,
      notes: parsed.data.notes || null,
    })
    .eq("id", idParsed.data)
    .eq("owner_id", user.id);

  if (error) {
    if (error.code === "22023") {
      return {
        ok: false as const,
        error:
          "Cannot change provider currency because linked financial transactions already exist. Create a new provider for a different currency instead.",
      };
    }
    return { ok: false as const, error: error.message };
  }

  await logActivity(supabase, user.id, {
    entityType: "provider",
    entityId: idParsed.data,
    action: "provider_updated",
    severity: "info",
    message: `Updated provider "${parsed.data.name}".`,
  });

  revalidatePath("/");
  revalidatePath("/providers");
  revalidatePath("/api-configuration");
  return { ok: true as const };
}

export async function updateProviderCredentialsAction(
  input: z.infer<typeof CredentialsSchema>
) {
  const parsed = CredentialsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid credentials.",
    };
  }

  if (!isEncryptionConfigured()) {
    return {
      ok: false as const,
      error:
        "Server encryption key (NEXORA_ENCRYPTION_KEY) is not configured. Set a 64-char hex key in .env.local before storing API credentials.",
    };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return {
      ok: false as const,
      error: "Unauthorized or Supabase not configured.",
    };
  }

  const encryptedKey = encryptSecret(parsed.data.apiKey);
  const keyHint = createSecretHint(parsed.data.apiKey);
  const encryptedSecret = parsed.data.apiSecret
    ? encryptSecret(parsed.data.apiSecret)
    : undefined;
  const secretHint = parsed.data.apiSecret
    ? createSecretHint(parsed.data.apiSecret)
    : undefined;

  const updatePayload: Record<string, unknown> = {
    api_base_url: parsed.data.apiBaseUrl,
    auth_header_name: parsed.data.authHeaderName,
    encrypted_api_key: encryptedKey,
    api_key_hint: keyHint,
    connection_status: "disconnected",
    last_error_message: null,
  };

  if (encryptedSecret !== undefined) {
    updatePayload.encrypted_api_secret = encryptedSecret;
    updatePayload.api_secret_hint = secretHint;
  }

  const { data: provider, error } = await supabase
    .from("providers")
    .update(updatePayload)
    .eq("id", parsed.data.providerId)
    .eq("owner_id", user.id)
    .select("id, name")
    .single();

  if (error || !provider) {
    return {
      ok: false as const,
      error: error?.message ?? "Failed to store credentials.",
    };
  }

  await logActivity(supabase, user.id, {
    entityType: "provider",
    entityId: provider.id,
    action: "credentials_updated",
    severity: "info",
    message: `Replaced encrypted API credentials for "${provider.name}" (${keyHint}).`,
  });

  revalidatePath("/providers");
  revalidatePath("/api-configuration");
  return { ok: true as const, hint: keyHint };
}

export async function toggleProviderEnabledAction(
  providerId: string,
  isEnabled: boolean
) {
  const idParsed = ProviderIdSchema.safeParse(providerId);
  if (!idParsed.success) {
    return { ok: false as const, error: "Invalid provider ID." };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return {
      ok: false as const,
      error: "Unauthorized or Supabase not configured.",
    };
  }

  const { data, error } = await supabase
    .from("providers")
    .update({ is_enabled: Boolean(isEnabled) })
    .eq("id", idParsed.data)
    .eq("owner_id", user.id)
    .select("id, name")
    .single();

  if (error || !data) {
    return {
      ok: false as const,
      error: error?.message ?? "Failed to update provider.",
    };
  }

  await logActivity(supabase, user.id, {
    entityType: "provider",
    entityId: data.id,
    action: isEnabled ? "provider_enabled" : "provider_disabled",
    severity: "info",
    message: `${isEnabled ? "Enabled" : "Disabled"} provider "${data.name}".`,
  });

  revalidatePath("/");
  revalidatePath("/providers");
  return { ok: true as const };
}

export async function testProviderConnectionAction(providerId: string) {
  const idParsed = ProviderIdSchema.safeParse(providerId);
  if (!idParsed.success) {
    return { ok: false as const, error: "Invalid provider ID." };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return {
      ok: false as const,
      error: "Unauthorized or Supabase not configured.",
    };
  }

  const { data: provider, error } = await supabase
    .from("providers")
    .select(
      "id, name, adapter_type, api_base_url, encrypted_api_key, encrypted_api_secret, auth_header_name"
    )
    .eq("id", idParsed.data)
    .eq("owner_id", user.id)
    .single();

  if (error || !provider) {
    return { ok: false as const, error: "Provider not found." };
  }

  if (!provider.api_base_url || !provider.encrypted_api_key) {
    return {
      ok: false as const,
      error: "Configure API Base URL and API Key before testing connection.",
    };
  }

  let apiKey: string;
  let apiSecret: string | null = null;
  try {
    apiKey = decryptSecret(provider.encrypted_api_key);
    if (provider.encrypted_api_secret) {
      apiSecret = decryptSecret(provider.encrypted_api_secret);
    }
  } catch {
    return {
      ok: false as const,
      error: "Unable to decrypt stored credentials. Verify NEXORA_ENCRYPTION_KEY.",
    };
  }

  const adapter = getProviderAdapter(provider.adapter_type as AdapterType);
  const result = await adapter.testConnection({
    baseUrl: provider.api_base_url,
    apiKey,
    apiSecret,
    authHeaderName: provider.auth_header_name,
  });

  // Never represent mock adapter responses as live verified API connections
  if (result.isMock) {
    await logActivity(supabase, user.id, {
      entityType: "provider",
      entityId: provider.id,
      action: "connection_test_mock",
      severity: "warning",
      message: `${provider.name} returned a local mock response (live connection status unchanged).`,
    });
    return {
      ok: false as const,
      error:
        "Local mock adapter response received. Mock responses cannot mark a provider as live-connected.",
      latencyMs: result.latencyMs,
      isMock: true,
    };
  }

  const now = new Date().toISOString();
  await supabase
    .from("providers")
    .update({
      connection_status: result.ok ? "connected" : "error",
      health_status: result.healthStatus,
      last_checked_at: now,
      last_error_message: result.ok ? null : result.message,
    })
    .eq("id", provider.id)
    .eq("owner_id", user.id);

  await logActivity(supabase, user.id, {
    entityType: "provider",
    entityId: provider.id,
    action: "connection_tested",
    severity: result.ok ? "success" : "error",
    message: `${provider.name} connection test ${result.ok ? "passed" : "failed"}: ${result.message}`,
    metadata: { latencyMs: result.latencyMs, isMock: false },
  });

  revalidatePath("/");
  revalidatePath("/providers");
  revalidatePath("/provider-performance");
  return {
    ok: result.ok,
    message: result.message,
    latencyMs: result.latencyMs,
    isMock: false,
  };
}

export async function syncProviderBalanceAction(providerId: string) {
  const idParsed = ProviderIdSchema.safeParse(providerId);
  if (!idParsed.success) {
    return { ok: false as const, error: "Invalid provider ID." };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return {
      ok: false as const,
      error: "Unauthorized or Supabase not configured.",
    };
  }

  const { data: provider, error } = await supabase
    .from("providers")
    .select(
      "id, name, adapter_type, api_base_url, encrypted_api_key, encrypted_api_secret, auth_header_name, current_balance, currency"
    )
    .eq("id", idParsed.data)
    .eq("owner_id", user.id)
    .single();

  if (error || !provider) {
    return { ok: false as const, error: "Provider not found." };
  }

  if (!provider.api_base_url || !provider.encrypted_api_key) {
    return {
      ok: false as const,
      error: "Configure API Base URL and API Key before syncing balance.",
    };
  }

  let apiKey: string;
  let apiSecret: string | null = null;
  try {
    apiKey = decryptSecret(provider.encrypted_api_key);
    if (provider.encrypted_api_secret) {
      apiSecret = decryptSecret(provider.encrypted_api_secret);
    }
  } catch {
    return {
      ok: false as const,
      error: "Unable to decrypt stored credentials. Verify NEXORA_ENCRYPTION_KEY.",
    };
  }

  const adapter = getProviderAdapter(provider.adapter_type as AdapterType);
  const result = await adapter.fetchBalance({
    baseUrl: provider.api_base_url,
    apiKey,
    apiSecret,
    authHeaderName: provider.auth_header_name,
  });

  // Strict guard: mock adapter results can NEVER update current_balance,
  // balance_source ('api_verified'), or last_balance_sync_at.
  if (result.isMock) {
    await logActivity(supabase, user.id, {
      entityType: "provider",
      entityId: provider.id,
      action: "balance_sync_mock_blocked",
      severity: "warning",
      message: `Blocked mock balance sync for "${provider.name}" (mock data cannot overwrite verified balances).`,
    });

    return {
      ok: false as const,
      error:
        "Local mock adapter response received. Mock data cannot update provider balance or mark it as API-verified.",
      isMock: true,
    };
  }

  const now = new Date().toISOString();

  if (result.ok && result.balance !== undefined) {
    const newCurrency = (result.currency || provider.currency).trim().toUpperCase();
    const { data: updatedProvider, error: updateError } = await supabase
      .from("providers")
      .update({
        current_balance: result.balance,
        currency: newCurrency,
        balance_source: "api_verified",
        connection_status: "connected",
        health_status: "healthy",
        last_checked_at: now,
        last_balance_sync_at: now,
        last_error_message: null,
      })
      .eq("id", provider.id)
      .eq("owner_id", user.id)
      .select("id")
      .single();

    if (updateError || !updatedProvider) {
      console.error("[NEXORA] Failed to persist synced provider balance", {
        providerId: provider.id,
        code: updateError?.code ?? null,
        message: updateError?.message ?? "No matching provider row updated",
      });

      const userError =
        updateError?.code === "22023"
          ? `Provider API returned currency ${newCurrency}, which conflicts with existing financial transactions in ${provider.currency}. Balance was not updated.`
          : updateError?.code === "40P01"
            ? "A concurrent financial update was in progress. Provider balance was not saved—please try again."
            : "Provider API responded, but saving the synchronized balance failed. Please try again.";

      return {
        ok: false as const,
        error: userError,
        isMock: false,
      };
    }

    const { error: logInsertError } = await supabase
      .from("provider_balance_logs")
      .insert({
        owner_id: user.id,
        provider_id: provider.id,
        previous_balance: provider.current_balance,
        recorded_balance: result.balance,
        currency: newCurrency,
        source: "api_verified",
        status: "success",
        checked_at: now,
      });

    if (logInsertError) {
      console.error(
        "[NEXORA] Provider balance updated, but failed to persist balance history log",
        {
          providerId: provider.id,
          code: logInsertError.code,
          message: logInsertError.message,
        }
      );

      revalidatePath("/");
      revalidatePath("/providers");
      revalidatePath("/transactions");
      revalidatePath("/provider-performance");

      return {
        ok: false as const,
        error:
          "Provider balance was updated, but its balance history log could not be saved.",
        balance: result.balance,
        currency: newCurrency,
        isMock: false,
      };
    }

    await logActivity(supabase, user.id, {
      entityType: "provider",
      entityId: provider.id,
      action: "balance_synced",
      severity: "success",
      message: `Synchronized balance for "${provider.name}" (${newCurrency} ${result.balance.toFixed(2)}).`,
      metadata: { latencyMs: result.latencyMs, isMock: false },
    });
  } else {
    const { error: failUpdateError } = await supabase
      .from("providers")
      .update({
        connection_status: "error",
        health_status: "down",
        last_checked_at: now,
        last_error_message: result.message,
      })
      .eq("id", provider.id)
      .eq("owner_id", user.id);

    if (failUpdateError) {
      console.error("[NEXORA] Failed to record provider sync failure status", {
        providerId: provider.id,
        code: failUpdateError.code,
        message: failUpdateError.message,
      });
    }

    await supabase.from("provider_balance_logs").insert({
      owner_id: user.id,
      provider_id: provider.id,
      previous_balance: provider.current_balance,
      recorded_balance: provider.current_balance,
      currency: provider.currency,
      source: "api_verified",
      status: "failed",
      error_message: result.message,
      checked_at: now,
    });

    await logActivity(supabase, user.id, {
      entityType: "provider",
      entityId: provider.id,
      action: "balance_sync_failed",
      severity: "error",
      message: `Balance sync failed for "${provider.name}": ${result.message}`,
    });
  }

  revalidatePath("/");
  revalidatePath("/providers");
  revalidatePath("/transactions");
  revalidatePath("/provider-performance");
  return {
    ok: result.ok,
    message: result.message,
    balance: result.balance,
    currency: result.currency,
    isMock: false,
  };
}

const ALLOWED_SERVICE_CATEGORIES = new Set([
  "paid_search",
  "social_ads",
  "display_programmatic",
  "sponsored_content",
  "video_advertising",
  "analytics_attribution",
  "other",
]);

function normalizeServiceCategory(raw?: string): string {
  const key = (raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return ALLOWED_SERVICE_CATEGORIES.has(key) ? key : "other";
}

export async function syncProviderServicesAction(providerId: string) {
  const idParsed = ProviderIdSchema.safeParse(providerId);
  if (!idParsed.success) {
    return { ok: false as const, error: "Invalid provider ID." };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return {
      ok: false as const,
      error: "Unauthorized or Supabase not configured.",
    };
  }

  const { data: provider, error } = await supabase
    .from("providers")
    .select(
      "id, name, adapter_type, api_base_url, encrypted_api_key, encrypted_api_secret, auth_header_name, currency"
    )
    .eq("id", idParsed.data)
    .eq("owner_id", user.id)
    .single();

  if (error || !provider) {
    return { ok: false as const, error: "Provider not found." };
  }

  if (!provider.api_base_url || !provider.encrypted_api_key) {
    return {
      ok: false as const,
      error: "Configure API Base URL and API Key before syncing services.",
    };
  }

  let apiKey: string;
  let apiSecret: string | null = null;
  try {
    apiKey = decryptSecret(provider.encrypted_api_key);
    if (provider.encrypted_api_secret) {
      apiSecret = decryptSecret(provider.encrypted_api_secret);
    }
  } catch {
    return {
      ok: false as const,
      error: "Unable to decrypt stored credentials. Verify NEXORA_ENCRYPTION_KEY.",
    };
  }

  const adapter = getProviderAdapter(provider.adapter_type as AdapterType);
  const result = await adapter.fetchServices({
    baseUrl: provider.api_base_url,
    apiKey,
    apiSecret,
    authHeaderName: provider.auth_header_name,
  });

  if (result.isMock) {
    await logActivity(supabase, user.id, {
      entityType: "provider",
      entityId: provider.id,
      action: "service_sync_mock_blocked",
      severity: "warning",
      message: `Blocked mock service sync for "${provider.name}" (mock data cannot overwrite live catalogue).`,
    });

    return {
      ok: false as const,
      error:
        "Local mock adapter response received. Mock data cannot write to the live service catalogue.",
      isMock: true,
    };
  }

  if (!result.ok) {
    await logActivity(supabase, user.id, {
      entityType: "provider",
      entityId: provider.id,
      action: "services_sync_failed",
      severity: "error",
      message: `Service sync failed for "${provider.name}": ${result.message}`,
    });

    return {
      ok: false as const,
      error: result.message,
      isMock: false,
    };
  }

  const now = new Date().toISOString();
  const { data: existingServices, error: svcLoadErr } = await supabase
    .from("services")
    .select("id, name")
    .eq("owner_id", user.id);

  if (svcLoadErr) {
    return {
      ok: false as const,
      error: "Failed to read existing service catalogue before syncing.",
      isMock: false,
    };
  }

  const serviceByName = new Map<string, string>();
  for (const svc of existingServices ?? []) {
    serviceByName.set(svc.name.trim().toLowerCase(), svc.id);
  }

  let syncedCount = 0;
  for (const item of result.services) {
    const cleanName = item.name.trim();
    if (!cleanName) continue;

    let serviceId = serviceByName.get(cleanName.toLowerCase());
    if (!serviceId) {
      const { data: createdSvc, error: createErr } = await supabase
        .from("services")
        .insert({
          owner_id: user.id,
          name: cleanName,
          category: normalizeServiceCategory(item.category),
          audience_availability: item.audienceScope ?? "both",
          unit_label: "per campaign",
          is_enabled: true,
        })
        .select("id")
        .single();

      if (createErr || !createdSvc) {
        console.error("[NEXORA] Failed to insert synced service", {
          providerId: provider.id,
          code: createErr?.code ?? null,
        });
        continue;
      }
      serviceId = createdSvc.id;
      serviceByName.set(cleanName.toLowerCase(), createdSvc.id);
    }

    const { error: mapErr } = await supabase
      .from("provider_services")
      .upsert(
        {
          owner_id: user.id,
          provider_id: provider.id,
          service_id: serviceId,
          external_service_id: item.externalId,
          provider_service_name: cleanName,
          audience_scope: item.audienceScope ?? "both",
          quoted_cost: item.quotedCost,
          currency: (item.currency || provider.currency).trim().toUpperCase(),
          availability_status: item.availability ?? "available",
          last_synced_at: now,
          is_enabled: true,
        },
        { onConflict: "provider_id,service_id,audience_scope" }
      );

    if (!mapErr) {
      syncedCount += 1;
    } else {
      console.error("[NEXORA] Failed to upsert synced provider_service", {
        providerId: provider.id,
        code: mapErr.code,
      });
    }
  }

  await logActivity(supabase, user.id, {
    entityType: "provider",
    entityId: provider.id,
    action: "services_synced",
    severity: "success",
    message: `Synchronized ${syncedCount} approved service mapping(s) from "${provider.name}".`,
    metadata: { syncedCount, receivedCount: result.services.length, latencyMs: result.latencyMs },
  });

  revalidatePath("/");
  revalidatePath("/providers");
  revalidatePath("/services");

  return {
    ok: true as const,
    syncedCount,
    message: `Synchronized ${syncedCount} service mapping(s) from ${provider.name}.`,
    isMock: false,
  };
}

export async function deleteProviderAction(providerId: string) {
  const idParsed = ProviderIdSchema.safeParse(providerId);
  if (!idParsed.success) {
    return { ok: false as const, error: "Invalid provider ID." };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return {
      ok: false as const,
      error: "Unauthorized or Supabase not configured.",
    };
  }

  // Block deletion if linked financial transactions exist
  const { data: linkedTx, error: txErr } = await supabase
    .from("transactions")
    .select("id")
    .eq("provider_id", idParsed.data)
    .eq("owner_id", user.id)
    .limit(1);

  if (txErr) {
    return {
      ok: false as const,
      error: "Unable to verify linked transactions before deletion.",
    };
  }

  if (linkedTx && linkedTx.length > 0) {
    return {
      ok: false as const,
      error:
        "Cannot delete this provider because linked financial transactions exist. Disable the provider instead to preserve your financial audit trail.",
    };
  }

  // Block deletion if any linked campaigns reference this provider (any status)
  const { data: linkedCampaigns, error: campErr } = await supabase
    .from("campaigns")
    .select("id")
    .eq("preferred_provider_id", idParsed.data)
    .eq("owner_id", user.id)
    .limit(1);

  if (campErr) {
    return {
      ok: false as const,
      error: "Unable to verify linked campaigns before deletion.",
    };
  }

  if (linkedCampaigns && linkedCampaigns.length > 0) {
    return {
      ok: false as const,
      error:
        "Cannot delete this provider because linked campaigns exist. Disable the provider instead to preserve your campaign and financial history.",
    };
  }

  const { data, error } = await supabase
    .from("providers")
    .delete()
    .eq("id", idParsed.data)
    .eq("owner_id", user.id)
    .select("id, name")
    .single();

  if (error) {
    if (error.code === "23503") {
      return {
        ok: false as const,
        error:
          "Cannot delete this provider because linked campaigns or financial transactions exist. Disable the provider instead to preserve your history.",
      };
    }
    return { ok: false as const, error: error.message };
  }

  await logActivity(supabase, user.id, {
    entityType: "provider",
    entityId: idParsed.data,
    action: "provider_deleted",
    severity: "warning",
    message: `Removed provider "${data?.name ?? idParsed.data}".`,
  });

  revalidatePath("/");
  revalidatePath("/providers");
  revalidatePath("/api-configuration");
  return { ok: true as const };
}

export async function initializeThreeProvidersAction() {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return {
      ok: false as const,
      error: "Unauthorized or Supabase not configured.",
    };
  }

  const defaults = [
    {
      owner_id: user.id,
      name: "Provider A — Primary Ads API",
      slug: "provider-a",
      adapter_type: "provider_a",
      auth_header_name: "Authorization",
      currency: "USD",
      current_balance: 0,
      balance_source: "manual",
      connection_status: "unconfigured",
      health_status: "unknown",
    },
    {
      owner_id: user.id,
      name: "Provider B — Regional Media Network",
      slug: "provider-b",
      adapter_type: "provider_b",
      auth_header_name: "X-API-Key",
      currency: "USD",
      current_balance: 0,
      balance_source: "manual",
      connection_status: "unconfigured",
      health_status: "unknown",
    },
    {
      owner_id: user.id,
      name: "Provider C — Global Programmatic",
      slug: "provider-c",
      adapter_type: "provider_c",
      auth_header_name: "X-Client-Key",
      currency: "USD",
      current_balance: 0,
      balance_source: "manual",
      connection_status: "unconfigured",
      health_status: "unknown",
    },
  ];

  const { error } = await supabase
    .from("providers")
    .upsert(defaults, { onConflict: "owner_id,slug", ignoreDuplicates: true });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  await logActivity(supabase, user.id, {
    entityType: "provider",
    action: "providers_initialized",
    severity: "info",
    message: "Initialized 3 unconfigured provider slots (Provider A, B, C).",
  });

  revalidatePath("/");
  revalidatePath("/providers");
  return { ok: true as const };
}
