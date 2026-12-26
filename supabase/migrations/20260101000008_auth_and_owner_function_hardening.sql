-- ============================================================================
-- NEXORA — Auth Bootstrap & Workspace Owner Function Security Hardening
-- Migration Order: Run AFTER 20260101000007_campaign_and_transaction_integrity_hardening.sql
--
-- Hardens the three remaining SECURITY DEFINER helper/bootstrap functions from
-- Migrations 0001 and 0002 without modifying applied migrations or rewriting
-- verified function bodies:
--   1. Explicitly pins ownership to `postgres` and `search_path = pg_catalog, pg_temp`
--      (every table and helper call in all three bodies is already schema-qualified).
--   2. Revokes default `PUBLIC` and `anon` EXECUTE privileges on `is_workspace_owner()`
--      while preserving `authenticated` EXECUTE (required by RLS policies).
--   3. Revokes `PUBLIC`, `anon`, and `authenticated` EXECUTE on
--      `bootstrap_nexora_workspace(UUID)` and `handle_new_auth_owner()`.
-- ============================================================================

-- 1. Harden public.is_workspace_owner()
ALTER FUNCTION public.is_workspace_owner()
  OWNER TO postgres;

ALTER FUNCTION public.is_workspace_owner()
  SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp;

REVOKE ALL ON FUNCTION public.is_workspace_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_workspace_owner() TO authenticated;

-- 2. Harden public.bootstrap_nexora_workspace(UUID)
ALTER FUNCTION public.bootstrap_nexora_workspace(UUID)
  OWNER TO postgres;

ALTER FUNCTION public.bootstrap_nexora_workspace(UUID)
  SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp;

REVOKE ALL ON FUNCTION public.bootstrap_nexora_workspace(UUID) FROM PUBLIC, anon, authenticated;

-- 3. Harden public.handle_new_auth_owner()
ALTER FUNCTION public.handle_new_auth_owner()
  OWNER TO postgres;

ALTER FUNCTION public.handle_new_auth_owner()
  SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp;

REVOKE ALL ON FUNCTION public.handle_new_auth_owner() FROM PUBLIC, anon, authenticated;
