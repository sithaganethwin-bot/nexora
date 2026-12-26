export type AdapterType = "provider_a" | "provider_b" | "provider_c" | "custom_http";
export type ConnectionStatus = "connected" | "disconnected" | "error" | "unconfigured";
export type HealthStatus = "healthy" | "degraded" | "down" | "unknown";
export type BalanceSource = "api_verified" | "manual";
export type AudienceMode = "sri_lanka" | "foreign";
export type AudienceScope = "sri_lanka" | "foreign" | "both";
export type AudienceConfigStatus = "configured" | "draft" | "paused";

export type ServiceCategory =
  | "paid_search"
  | "social_ads"
  | "display_programmatic"
  | "sponsored_content"
  | "video_advertising"
  | "analytics_attribution"
  | "other";

export type AvailabilityStatus = "available" | "limited" | "unavailable";

export type CampaignStatus =
  | "draft"
  | "scheduled"
  | "active"
  | "paused"
  | "completed"
  | "cancelled";

export type TransactionType =
  | "top_up"
  | "campaign_expense"
  | "refund"
  | "adjustment";

export type ActivityEntityType =
  | "provider"
  | "audience"
  | "service"
  | "campaign"
  | "transaction"
  | "system"
  | "auth";

export type ActivitySeverity = "info" | "success" | "warning" | "error";

/**
 * Client-safe Provider record.
 * NEVER includes encrypted_api_key or encrypted_api_secret.
 */
export interface ProviderRecord {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  adapter_type: AdapterType;
  api_base_url: string | null;
  api_key_hint: string | null;
  api_secret_hint: string | null;
  auth_header_name: string;
  connection_status: ConnectionStatus;
  health_status: HealthStatus;
  current_balance: number;
  balance_source: BalanceSource;
  currency: string;
  last_checked_at: string | null;
  last_balance_sync_at: string | null;
  last_error_message: string | null;
  is_enabled: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
  has_api_key?: boolean;
  service_count?: number;
}

export interface AudienceRecord {
  id: string;
  owner_id: string;
  mode: AudienceMode;
  name: string;
  country_codes: string[];
  region_label: string | null;
  monthly_budget: number;
  currency: string;
  preferred_provider_id: string | null;
  is_enabled: boolean;
  configuration_status: AudienceConfigStatus;
  targeting_notes: string | null;
  created_at: string;
  updated_at: string;
  active_campaigns_count?: number;
  preferred_provider_name?: string | null;
}

export interface ServiceRecord {
  id: string;
  owner_id: string;
  name: string;
  category: ServiceCategory;
  description: string | null;
  audience_availability: AudienceScope;
  unit_label: string;
  is_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProviderServiceRecord {
  id: string;
  owner_id: string;
  provider_id: string;
  service_id: string;
  external_service_id: string | null;
  provider_service_name: string | null;
  audience_scope: AudienceScope;
  quoted_cost: number;
  currency: string;
  availability_status: AvailabilityStatus;
  last_synced_at: string | null;
  is_enabled: boolean;
  created_at: string;
  updated_at: string;
  provider?: Pick<
    ProviderRecord,
    "id" | "name" | "health_status" | "connection_status" | "currency" | "is_enabled"
  >;
  service?: Pick<ServiceRecord, "id" | "name" | "category" | "unit_label">;
}

export interface CampaignRecord {
  id: string;
  owner_id: string;
  name: string;
  audience_id: string | null;
  audience_mode: AudienceMode;
  target_country: string;
  service_id: string | null;
  service_category: string;
  preferred_provider_id: string | null;
  config_id: string | null;
  budget: number;
  spent_amount: number;
  currency: string;
  start_date: string | null;
  end_date: string | null;
  status: CampaignStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
  provider?: { id: string; name: string } | null;
  audience?: { id: string; name: string; mode: AudienceMode } | null;
  service?: { id: string; name: string; category: ServiceCategory } | null;
}

export interface TransactionRecord {
  id: string;
  owner_id: string;
  provider_id: string | null;
  campaign_id: string | null;
  type: TransactionType;
  amount: number;
  currency: string;
  verification_source: BalanceSource;
  applied_to_provider_balance?: boolean;
  applied_provider_balance_delta?: number;
  applied_to_campaign_spend?: boolean;
  applied_campaign_spend_delta?: number;
  reference_code: string | null;
  description: string | null;
  occurred_at: string;
  created_at: string;
  provider?: { id: string; name: string } | null;
  campaign?: { id: string; name: string } | null;
}

export interface ProviderBalanceLogRecord {
  id: string;
  owner_id: string;
  provider_id: string;
  previous_balance: number | null;
  recorded_balance: number;
  currency: string;
  source: BalanceSource;
  status: "success" | "failed";
  error_message: string | null;
  checked_at: string;
  provider?: { id: string; name: string } | null;
}

export interface ActivityLogRecord {
  id: string;
  owner_id: string;
  entity_type: ActivityEntityType;
  entity_id: string | null;
  action: string;
  severity: ActivitySeverity;
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export const SERVICE_CATEGORIES: { value: ServiceCategory; label: string }[] = [
  { value: "paid_search", label: "Paid Search Advertising" },
  { value: "social_ads", label: "Paid Social Media Ads" },
  { value: "display_programmatic", label: "Display & Programmatic" },
  { value: "sponsored_content", label: "Sponsored Content & PR" },
  { value: "video_advertising", label: "Video & Streaming Ads" },
  { value: "analytics_attribution", label: "Analytics & Attribution" },
  { value: "other", label: "Other Approved Promotion" },
];

export const FOREIGN_COUNTRY_OPTIONS = [
  { code: "US", name: "United States" },
  { code: "GB", name: "United Kingdom" },
  { code: "AU", name: "Australia" },
  { code: "CA", name: "Canada" },
  { code: "SG", name: "Singapore" },
  { code: "AE", name: "United Arab Emirates" },
  { code: "DE", name: "Germany" },
  { code: "FR", name: "France" },
  { code: "IN", name: "India" },
  { code: "JP", name: "Japan" },
  { code: "NZ", name: "New Zealand" },
  { code: "NL", name: "Netherlands" },
];

export const CURRENCY_OPTIONS = ["USD", "LKR", "EUR", "GBP", "SGD", "AUD", "AED"];

/**
 * Safe column list for selecting providers without exposing encrypted secrets.
 */
export const PROVIDER_SAFE_COLUMNS =
  "id, owner_id, name, slug, adapter_type, api_base_url, api_key_hint, api_secret_hint, auth_header_name, connection_status, health_status, current_balance, balance_source, currency, last_checked_at, last_balance_sync_at, last_error_message, is_enabled, notes, created_at, updated_at";
