-- ============================================================================
-- NEXORA — Private Single-Owner RLS Hardening & Safe Provider View
-- ============================================================================

-- 1. Revoke all direct privileges from the public anonymous role
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;

-- 2. Single-owner registry table (optional database-level lock to one auth.users row)
CREATE TABLE IF NOT EXISTS public.workspace_owner (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton = TRUE),
  owner_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.workspace_owner ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_select_workspace_owner" ON public.workspace_owner;
CREATE POLICY "owner_select_workspace_owner"
  ON public.workspace_owner
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid());

-- Helper function: returns true if no workspace_owner lock is set yet,
-- OR if auth.uid() matches the single registered workspace owner.
CREATE OR REPLACE FUNCTION public.is_workspace_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND (
      NOT EXISTS (SELECT 1 FROM public.workspace_owner)
      OR EXISTS (
        SELECT 1 FROM public.workspace_owner WHERE owner_id = auth.uid()
      )
    );
$$;

-- 3. Tighten RLS policies across all 9 domain tables to require BOTH
--    owner_id = auth.uid() AND public.is_workspace_owner()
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
      'CREATE POLICY "owner_select_%I" ON public.%I FOR SELECT TO authenticated USING (owner_id = auth.uid() AND public.is_workspace_owner())',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "owner_insert_%I" ON public.%I FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND public.is_workspace_owner())',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "owner_update_%I" ON public.%I FOR UPDATE TO authenticated USING (owner_id = auth.uid() AND public.is_workspace_owner()) WITH CHECK (owner_id = auth.uid() AND public.is_workspace_owner())',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "owner_delete_%I" ON public.%I FOR DELETE TO authenticated USING (owner_id = auth.uid() AND public.is_workspace_owner())',
      tbl, tbl
    );
  END LOOP;
END;
$$;

-- 4. Client-safe view of providers that omits encrypted API credentials
CREATE OR REPLACE VIEW public.providers_safe
WITH (security_invoker = true)
AS
SELECT
  id,
  owner_id,
  name,
  slug,
  adapter_type,
  api_base_url,
  api_key_hint,
  api_secret_hint,
  auth_header_name,
  connection_status,
  health_status,
  current_balance,
  balance_source,
  currency,
  last_checked_at,
  last_balance_sync_at,
  last_error_message,
  is_enabled,
  notes,
  created_at,
  updated_at
FROM public.providers;

GRANT SELECT ON public.providers_safe TO authenticated;
