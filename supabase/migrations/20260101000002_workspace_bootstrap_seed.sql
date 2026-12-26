-- ============================================================================
-- NEXORA — Safe Idempotent Workspace Bootstrap Migration
-- Configures:
--   1. Private single-owner lock in public.workspace_owner
--   2. Independent Sri Lanka (LK) & Foreign audience modes (zero fake budgets)
--   3. Three initial external provider slots (NO invented API credentials)
-- Safe to re-run: uses ON CONFLICT DO NOTHING and never deletes existing data.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.bootstrap_nexora_workspace(p_owner_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_owner_id IS NULL THEN
    RETURN;
  END IF;

  -- 1. Lock workspace to the single private owner (first registered user)
  INSERT INTO public.workspace_owner (singleton, owner_id)
  VALUES (TRUE, p_owner_id)
  ON CONFLICT (singleton) DO NOTHING;

  -- Only seed for the registered single workspace owner
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_owner WHERE owner_id = p_owner_id
  ) THEN
    RETURN;
  END IF;

  -- 2. Independent Audience Modes: Sri Lanka (LK) & Foreign
  INSERT INTO public.audiences (
    owner_id,
    mode,
    name,
    country_codes,
    region_label,
    monthly_budget,
    currency,
    is_enabled,
    configuration_status,
    targeting_notes
  )
  VALUES
    (
      p_owner_id,
      'sri_lanka',
      'Sri Lanka Audience',
      ARRAY['LK'],
      'Sri Lanka (Nationwide)',
      0,
      'LKR',
      TRUE,
      'draft',
      'Independent Sri Lanka (LK) campaign configuration.'
    ),
    (
      p_owner_id,
      'foreign',
      'Foreign Audience',
      ARRAY['US', 'GB', 'AU', 'CA', 'SG'],
      'International Markets',
      0,
      'USD',
      TRUE,
      'draft',
      'Independent Foreign audience configuration with selectable countries.'
    )
  ON CONFLICT (owner_id, mode) DO NOTHING;

  -- 3. Three Initial Unconfigured Provider Slots (NO invented API keys or balances)
  INSERT INTO public.providers (
    owner_id,
    name,
    slug,
    adapter_type,
    api_base_url,
    encrypted_api_key,
    api_key_hint,
    auth_header_name,
    connection_status,
    health_status,
    current_balance,
    balance_source,
    currency,
    is_enabled,
    notes
  )
  VALUES
    (
      p_owner_id,
      'Provider A — Primary Ads API',
      'provider-a',
      'provider_a',
      NULL,
      NULL,
      NULL,
      'Authorization',
      'unconfigured',
      'unknown',
      0,
      'manual',
      'USD',
      TRUE,
      'Configure your authorized Provider A endpoint and API credentials inside NEXORA.'
    ),
    (
      p_owner_id,
      'Provider B — Regional Media Network',
      'provider-b',
      'provider_b',
      NULL,
      NULL,
      NULL,
      'X-API-Key',
      'unconfigured',
      'unknown',
      0,
      'manual',
      'USD',
      TRUE,
      'Configure your authorized Provider B endpoint and API credentials inside NEXORA.'
    ),
    (
      p_owner_id,
      'Provider C — Global Programmatic',
      'provider-c',
      'provider_c',
      NULL,
      NULL,
      NULL,
      'X-Client-Key',
      'unconfigured',
      'unknown',
      0,
      'manual',
      'USD',
      TRUE,
      'Configure your authorized Provider C endpoint and API credentials inside NEXORA.'
    )
  ON CONFLICT (owner_id, slug) DO NOTHING;
END;
$$;

-- Trigger: automatically bootstrap the workspace when the private owner account is created
CREATE OR REPLACE FUNCTION public.handle_new_auth_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only auto-bootstrap if no workspace owner has been registered yet
  IF NOT EXISTS (SELECT 1 FROM public.workspace_owner) THEN
    PERFORM public.bootstrap_nexora_workspace(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_nexora_bootstrap_owner ON auth.users;
CREATE TRIGGER trg_nexora_bootstrap_owner
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_owner();

-- Safe one-time check: if an owner user already exists in auth.users, bootstrap now
DO $$
DECLARE
  existing_owner UUID;
BEGIN
  SELECT id INTO existing_owner
  FROM auth.users
  ORDER BY created_at ASC
  LIMIT 1;

  IF existing_owner IS NOT NULL THEN
    PERFORM public.bootstrap_nexora_workspace(existing_owner);
  END IF;
END;
$$;
