-- ============================================================================
-- NEXORA — Authenticated Role Table Privileges (Idempotent)
-- Restores explicit table-level DML grants for the `authenticated` role on
-- the 9 NEXORA domain tables and `providers_safe` view.
--
-- Security invariants preserved:
--   - No grants to `anon` or `public`
--   - No direct grants on `public.workspace_owner`
--   - Row Level Security (RLS) and all single-owner policies remain unchanged
--   - Existing function security settings and ownership remain unchanged
-- ============================================================================

GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.providers,
  public.audiences,
  public.services,
  public.provider_services,
  public.campaign_configs,
  public.campaigns,
  public.transactions,
  public.provider_balance_logs,
  public.activity_logs
TO authenticated;

GRANT SELECT ON TABLE public.providers_safe TO authenticated;
