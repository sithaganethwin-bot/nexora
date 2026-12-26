-- ============================================================================
-- NEXORA — Personal Multi-Provider Campaign Management Dashboard
-- Initial PostgreSQL Schema & Row Level Security (RLS) Policies
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper trigger function for updated_at timestamps
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. PROVIDERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  slug TEXT NOT NULL CHECK (char_length(trim(slug)) > 0),
  adapter_type TEXT NOT NULL DEFAULT 'provider_a'
    CHECK (adapter_type IN ('provider_a', 'provider_b', 'provider_c', 'custom_http')),
  api_base_url TEXT,
  -- Server-side AES-256-GCM encrypted credentials; never exposed to client UI
  encrypted_api_key TEXT,
  api_key_hint TEXT,
  encrypted_api_secret TEXT,
  api_secret_hint TEXT,
  auth_header_name TEXT NOT NULL DEFAULT 'Authorization',
  connection_status TEXT NOT NULL DEFAULT 'unconfigured'
    CHECK (connection_status IN ('connected', 'disconnected', 'error', 'unconfigured')),
  health_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (health_status IN ('healthy', 'degraded', 'down', 'unknown')),
  current_balance NUMERIC(14, 4) NOT NULL DEFAULT 0,
  balance_source TEXT NOT NULL DEFAULT 'manual'
    CHECK (balance_source IN ('api_verified', 'manual')),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (char_length(currency) = 3),
  last_checked_at TIMESTAMPTZ,
  last_balance_sync_at TIMESTAMPTZ,
  last_error_message TEXT,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT providers_owner_slug_unique UNIQUE (owner_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_providers_owner_id ON public.providers(owner_id);
CREATE INDEX IF NOT EXISTS idx_providers_status ON public.providers(owner_id, is_enabled, connection_status);

DROP TRIGGER IF EXISTS trg_providers_updated_at ON public.providers;
CREATE TRIGGER trg_providers_updated_at
  BEFORE UPDATE ON public.providers
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================================
-- 2. AUDIENCES (Sri Lanka & Foreign modes — strictly independent)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.audiences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('sri_lanka', 'foreign')),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  country_codes TEXT[] NOT NULL DEFAULT '{}',
  region_label TEXT,
  monthly_budget NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (monthly_budget >= 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (char_length(currency) = 3),
  preferred_provider_id UUID REFERENCES public.providers(id) ON DELETE SET NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  configuration_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (configuration_status IN ('configured', 'draft', 'paused')),
  targeting_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT audiences_owner_mode_unique UNIQUE (owner_id, mode)
);

CREATE INDEX IF NOT EXISTS idx_audiences_owner_id ON public.audiences(owner_id);

DROP TRIGGER IF EXISTS trg_audiences_updated_at ON public.audiences;
CREATE TRIGGER trg_audiences_updated_at
  BEFORE UPDATE ON public.audiences
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================================
-- 3. SERVICES (Unified approved campaign service catalogue)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  category TEXT NOT NULL DEFAULT 'social_ads'
    CHECK (category IN (
      'paid_search',
      'social_ads',
      'display_programmatic',
      'sponsored_content',
      'video_advertising',
      'analytics_attribution',
      'other'
    )),
  description TEXT,
  audience_availability TEXT NOT NULL DEFAULT 'both'
    CHECK (audience_availability IN ('sri_lanka', 'foreign', 'both')),
  unit_label TEXT NOT NULL DEFAULT 'per campaign',
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_services_owner_id ON public.services(owner_id);
CREATE INDEX IF NOT EXISTS idx_services_category ON public.services(owner_id, category, is_enabled);

DROP TRIGGER IF EXISTS trg_services_updated_at ON public.services;
CREATE TRIGGER trg_services_updated_at
  BEFORE UPDATE ON public.services
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================================
-- 4. PROVIDER_SERVICES (Provider-specific mapping & transparent pricing)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.provider_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES public.providers(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  external_service_id TEXT,
  provider_service_name TEXT,
  audience_scope TEXT NOT NULL DEFAULT 'both'
    CHECK (audience_scope IN ('sri_lanka', 'foreign', 'both')),
  quoted_cost NUMERIC(14, 4) NOT NULL DEFAULT 0 CHECK (quoted_cost >= 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (char_length(currency) = 3),
  availability_status TEXT NOT NULL DEFAULT 'available'
    CHECK (availability_status IN ('available', 'limited', 'unavailable')),
  last_synced_at TIMESTAMPTZ,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT provider_services_unique UNIQUE (provider_id, service_id, audience_scope)
);

CREATE INDEX IF NOT EXISTS idx_provider_services_owner ON public.provider_services(owner_id);
CREATE INDEX IF NOT EXISTS idx_provider_services_provider ON public.provider_services(provider_id);
CREATE INDEX IF NOT EXISTS idx_provider_services_service ON public.provider_services(service_id);

DROP TRIGGER IF EXISTS trg_provider_services_updated_at ON public.provider_services;
CREATE TRIGGER trg_provider_services_updated_at
  BEFORE UPDATE ON public.provider_services
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================================
-- 5. CAMPAIGN_CONFIGS (Reusable audience/provider/service templates)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.campaign_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  audience_id UUID NOT NULL REFERENCES public.audiences(id) ON DELETE CASCADE,
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  preferred_provider_id UUID REFERENCES public.providers(id) ON DELETE SET NULL,
  default_budget NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (default_budget >= 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (char_length(currency) = 3),
  target_countries TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_campaign_configs_owner ON public.campaign_configs(owner_id);

DROP TRIGGER IF EXISTS trg_campaign_configs_updated_at ON public.campaign_configs;
CREATE TRIGGER trg_campaign_configs_updated_at
  BEFORE UPDATE ON public.campaign_configs
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================================
-- 6. CAMPAIGNS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  audience_id UUID REFERENCES public.audiences(id) ON DELETE SET NULL,
  audience_mode TEXT NOT NULL CHECK (audience_mode IN ('sri_lanka', 'foreign')),
  target_country TEXT NOT NULL CHECK (char_length(trim(target_country)) > 0),
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  service_category TEXT NOT NULL DEFAULT 'social_ads',
  preferred_provider_id UUID REFERENCES public.providers(id) ON DELETE SET NULL,
  config_id UUID REFERENCES public.campaign_configs(id) ON DELETE SET NULL,
  budget NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (budget >= 0),
  spent_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (spent_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (char_length(currency) = 3),
  start_date DATE,
  end_date DATE,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'active', 'paused', 'completed', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT campaigns_date_order CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_campaigns_owner_id ON public.campaigns(owner_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON public.campaigns(owner_id, status);
CREATE INDEX IF NOT EXISTS idx_campaigns_audience ON public.campaigns(owner_id, audience_mode);
CREATE INDEX IF NOT EXISTS idx_campaigns_provider ON public.campaigns(preferred_provider_id);

DROP TRIGGER IF EXISTS trg_campaigns_updated_at ON public.campaigns;
CREATE TRIGGER trg_campaigns_updated_at
  BEFORE UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================================
-- 7. TRANSACTIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id UUID REFERENCES public.providers(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('top_up', 'campaign_expense', 'refund', 'adjustment')),
  amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (char_length(currency) = 3),
  verification_source TEXT NOT NULL DEFAULT 'manual'
    CHECK (verification_source IN ('manual', 'api_verified')),
  reference_code TEXT,
  description TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_owner_id ON public.transactions(owner_id);
CREATE INDEX IF NOT EXISTS idx_transactions_occurred_at ON public.transactions(owner_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_provider ON public.transactions(provider_id);
CREATE INDEX IF NOT EXISTS idx_transactions_campaign ON public.transactions(campaign_id);

-- ============================================================================
-- 8. PROVIDER_BALANCE_LOGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.provider_balance_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES public.providers(id) ON DELETE CASCADE,
  previous_balance NUMERIC(14, 4),
  recorded_balance NUMERIC(14, 4) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (char_length(currency) = 3),
  source TEXT NOT NULL CHECK (source IN ('api_verified', 'manual')),
  status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'failed')),
  error_message TEXT,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_balance_logs_owner ON public.provider_balance_logs(owner_id, checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_balance_logs_provider ON public.provider_balance_logs(provider_id, checked_at DESC);

-- ============================================================================
-- 9. ACTIVITY_LOGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL
    CHECK (entity_type IN ('provider', 'audience', 'service', 'campaign', 'transaction', 'system', 'auth')),
  entity_id UUID,
  action TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'success', 'warning', 'error')),
  message TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_owner ON public.activity_logs(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_entity ON public.activity_logs(owner_id, entity_type);

-- ============================================================================
-- ROW LEVEL SECURITY (Private Single-Owner Isolation)
-- ============================================================================
ALTER TABLE public.providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audiences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_balance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Policies: Authenticated owner can only access their own records
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'providers',
    'audiences',
    'services',
    'provider_services',
    'campaign_configs',
    'campaigns',
    'transactions',
    'provider_balance_logs',
    'activity_logs'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "owner_select_%I" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "owner_insert_%I" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "owner_update_%I" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "owner_delete_%I" ON public.%I', tbl, tbl);

    EXECUTE format(
      'CREATE POLICY "owner_select_%I" ON public.%I FOR SELECT TO authenticated USING (owner_id = auth.uid())',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "owner_insert_%I" ON public.%I FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid())',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "owner_update_%I" ON public.%I FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid())',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "owner_delete_%I" ON public.%I FOR DELETE TO authenticated USING (owner_id = auth.uid())',
      tbl, tbl
    );
  END LOOP;
END;
$$;
