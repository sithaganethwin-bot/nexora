import { getAuthenticatedOwner } from "@/lib/supabase/server";
import {
  PROVIDER_SAFE_COLUMNS,
  type ActivityLogRecord,
  type AudienceRecord,
  type CampaignRecord,
  type ProviderBalanceLogRecord,
  type ProviderRecord,
  type ProviderServiceRecord,
  type ServiceRecord,
  type TransactionRecord,
} from "@/types/database";

export async function getWorkspaceContext() {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  return {
    configured,
    userEmail: user?.email ?? null,
    userId: user?.id ?? null,
    supabase,
  };
}

export async function fetchProviders(): Promise<{
  configured: boolean;
  providers: ProviderRecord[];
  error: string | null;
}> {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { configured, providers: [], error: null };
  }

  const [{ data: providers, error: providersError }, { data: mappingCounts }] =
    await Promise.all([
      supabase
        .from("providers")
        .select(PROVIDER_SAFE_COLUMNS)
        .eq("owner_id", user.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("provider_services")
        .select("provider_id")
        .eq("owner_id", user.id)
        .eq("is_enabled", true),
    ]);

  if (providersError) {
    return { configured: true, providers: [], error: providersError.message };
  }

  const countMap = new Map<string, number>();
  for (const row of mappingCounts ?? []) {
    countMap.set(row.provider_id, (countMap.get(row.provider_id) ?? 0) + 1);
  }

  const normalized: ProviderRecord[] = (providers ?? []).map((p) => ({
    ...p,
    current_balance: Number(p.current_balance ?? 0),
    has_api_key: Boolean(p.api_key_hint),
    service_count: countMap.get(p.id) ?? 0,
  }));

  return { configured: true, providers: normalized, error: null };
}

export async function fetchAudiences(): Promise<{
  configured: boolean;
  audiences: AudienceRecord[];
  error: string | null;
}> {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { configured, audiences: [], error: null };
  }

  const [
    { data: audiences, error: audiencesError },
    { data: activeCampaigns, error: campaignsError },
    { data: providers, error: providersError },
  ] = await Promise.all([
    supabase
      .from("audiences")
      .select("*")
      .eq("owner_id", user.id)
      .order("mode", { ascending: true }),
    supabase
      .from("campaigns")
      .select("audience_mode, status")
      .eq("owner_id", user.id)
      .eq("status", "active"),
    supabase
      .from("providers")
      .select("id, name")
      .eq("owner_id", user.id),
  ]);

  const queryError =
    audiencesError?.message ??
    campaignsError?.message ??
    providersError?.message ??
    null;

  if (queryError) {
    return { configured: true, audiences: [], error: queryError };
  }

  const providerNameMap = new Map<string, string>();
  for (const p of providers ?? []) {
    providerNameMap.set(p.id, p.name);
  }

  const activeCountByMode = new Map<string, number>();
  for (const c of activeCampaigns ?? []) {
    activeCountByMode.set(
      c.audience_mode,
      (activeCountByMode.get(c.audience_mode) ?? 0) + 1
    );
  }

  const normalized: AudienceRecord[] = (audiences ?? []).map((a) => ({
    ...a,
    monthly_budget: Number(a.monthly_budget ?? 0),
    active_campaigns_count: activeCountByMode.get(a.mode) ?? 0,
    preferred_provider_name: a.preferred_provider_id
      ? providerNameMap.get(a.preferred_provider_id) ?? null
      : null,
  }));

  return { configured: true, audiences: normalized, error: null };
}

export async function fetchServicesAndMappings(): Promise<{
  configured: boolean;
  services: ServiceRecord[];
  mappings: ProviderServiceRecord[];
  providers: ProviderRecord[];
  error: string | null;
}> {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { configured, services: [], mappings: [], providers: [], error: null };
  }

  const [
    { data: services, error: servicesError },
    { data: mappings, error: mappingsError },
    { providers, error: providersError },
  ] = await Promise.all([
    supabase
      .from("services")
      .select("*")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("provider_services")
      .select(
        "*, provider:providers(id, name, health_status, connection_status, currency, is_enabled), service:services(id, name, category, unit_label)"
      )
      .eq("owner_id", user.id)
      .order("quoted_cost", { ascending: true }),
    fetchProviders(),
  ]);

  const queryError =
    servicesError?.message ?? mappingsError?.message ?? providersError ?? null;

  if (queryError) {
    return {
      configured: true,
      services: [],
      mappings: [],
      providers: [],
      error: queryError,
    };
  }

  const normalizedMappings: ProviderServiceRecord[] = (mappings ?? []).map((m) => ({
    ...m,
    quoted_cost: Number(m.quoted_cost ?? 0),
  }));

  return {
    configured: true,
    services: (services ?? []) as ServiceRecord[],
    mappings: normalizedMappings,
    providers,
    error: null,
  };
}

export async function fetchCampaigns(): Promise<{
  configured: boolean;
  campaigns: CampaignRecord[];
  error: string | null;
}> {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { configured, campaigns: [], error: null };
  }

  const { data, error } = await supabase
    .from("campaigns")
    .select(
      "*, provider:providers(id, name), audience:audiences(id, name, mode), service:services(id, name, category)"
    )
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return { configured: true, campaigns: [], error: error.message };
  }

  const normalized: CampaignRecord[] = (data ?? []).map((c) => ({
    ...c,
    budget: Number(c.budget ?? 0),
    spent_amount: Number(c.spent_amount ?? 0),
  }));

  return { configured: true, campaigns: normalized, error: null };
}

export async function fetchCampaignById(campaignId: string): Promise<{
  configured: boolean;
  campaign: CampaignRecord | null;
  transactions: TransactionRecord[];
}> {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { configured, campaign: null, transactions: [] };
  }

  const [{ data: campaign }, { data: transactions }] = await Promise.all([
    supabase
      .from("campaigns")
      .select(
        "*, provider:providers(id, name), audience:audiences(id, name, mode), service:services(id, name, category)"
      )
      .eq("id", campaignId)
      .eq("owner_id", user.id)
      .single(),
    supabase
      .from("transactions")
      .select("*, provider:providers(id, name), campaign:campaigns(id, name)")
      .eq("campaign_id", campaignId)
      .eq("owner_id", user.id)
      .order("occurred_at", { ascending: false }),
  ]);

  if (!campaign) {
    return { configured: true, campaign: null, transactions: [] };
  }

  return {
    configured: true,
    campaign: {
      ...campaign,
      budget: Number(campaign.budget ?? 0),
      spent_amount: Number(campaign.spent_amount ?? 0),
    } as CampaignRecord,
    transactions: (transactions ?? []).map((t) => ({
      ...t,
      amount: Number(t.amount ?? 0),
    })) as TransactionRecord[],
  };
}

export async function fetchTransactions(): Promise<{
  configured: boolean;
  transactions: TransactionRecord[];
  balanceLogs: ProviderBalanceLogRecord[];
  error: string | null;
}> {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { configured, transactions: [], balanceLogs: [], error: null };
  }

  const [
    { data: transactions, error: txError },
    { data: balanceLogs, error: logError },
  ] = await Promise.all([
    supabase
      .from("transactions")
      .select("*, provider:providers(id, name), campaign:campaigns(id, name)")
      .eq("owner_id", user.id)
      .order("occurred_at", { ascending: false })
      .limit(250),
    supabase
      .from("provider_balance_logs")
      .select("*, provider:providers(id, name)")
      .eq("owner_id", user.id)
      .order("checked_at", { ascending: false })
      .limit(100),
  ]);

  const queryError = txError?.message ?? logError?.message ?? null;

  return {
    configured: true,
    transactions: (transactions ?? []).map((t) => ({
      ...t,
      amount: Number(t.amount ?? 0),
    })) as TransactionRecord[],
    balanceLogs: (balanceLogs ?? []).map((l) => ({
      ...l,
      previous_balance:
        l.previous_balance !== null ? Number(l.previous_balance) : null,
      recorded_balance: Number(l.recorded_balance ?? 0),
    })) as ProviderBalanceLogRecord[],
    error: queryError,
  };
}

export async function fetchActivityLogs(limit = 100): Promise<{
  configured: boolean;
  logs: ActivityLogRecord[];
  error: string | null;
}> {
  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return { configured, logs: [], error: null };
  }

  const { data, error } = await supabase
    .from("activity_logs")
    .select("*")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    return { configured: true, logs: [], error: error.message };
  }

  return {
    configured: true,
    logs: (data ?? []) as ActivityLogRecord[],
    error: null,
  };
}
