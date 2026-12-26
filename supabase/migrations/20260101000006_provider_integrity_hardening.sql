-- ============================================================================
-- NEXORA — Provider Database-Level Integrity Hardening (Concurrency-Safe)
-- Migration Order: Run AFTER 20260101000005_atomic_transaction_rpcs.sql
--
-- Protections enforced at the PostgreSQL layer (cannot be bypassed by any path):
--   1. transactions.provider_id FK -> ON DELETE RESTRICT
--      Makes it physically impossible to orphan financial transaction history.
--   2. campaigns.preferred_provider_id FK -> ON DELETE RESTRICT
--      Preserves all campaign history regardless of campaign status.
--   3. Serialized provider currency immutability when linked transactions exist:
--      - BEFORE UPDATE OF currency trigger on public.providers explicitly acquires
--        a row-level FOR UPDATE lock on the provider row BEFORE checking EXISTS
--        against public.transactions (which takes a fresh READ COMMITTED snapshot
--        after lock acquisition).
--      - BEFORE INSERT trigger on public.transactions acquires a FOR SHARE lock
--        on the referenced public.providers row and enforces exact currency match
--        against providers.currency (SQLSTATE 22023) across ALL insert paths.
--   4. Least-privilege function permissions:
--      EXECUTE revoked from PUBLIC, anon, and authenticated (PostgreSQL invokes
--      triggers without requiring EXECUTE privilege on the trigger function).
--
-- Safety:
--   - Non-destructive & idempotent; never modifies or deletes existing rows.
--   - Matches only single-column FKs (array_length(c.conkey, 1) = 1) and safely
--     handles zero, one, or multiple pre-existing matching single-column FKs.
--   - Preserves all existing columns, data, indexes, RLS policies, and RPCs.
-- ============================================================================

-- 1. Harden transactions.provider_id single-column FK(s) to ON DELETE RESTRICT
DO $$
DECLARE
  v_fk RECORD;
  v_has_restrict BOOLEAN := FALSE;
BEGIN
  FOR v_fk IN
    SELECT c.conname, c.confdeltype
    FROM pg_constraint c
    JOIN pg_attribute a
      ON a.attrelid = c.conrelid
     AND a.attnum = c.conkey[1]
    WHERE c.conrelid = 'public.transactions'::regclass
      AND c.confrelid = 'public.providers'::regclass
      AND c.contype = 'f'
      AND array_length(c.conkey, 1) = 1
      AND a.attname = 'provider_id'
    ORDER BY (c.confdeltype = 'r') DESC, c.conname ASC
  LOOP
    IF v_fk.confdeltype = 'r' AND NOT v_has_restrict THEN
      -- Keep one existing ON DELETE RESTRICT FK intact
      v_has_restrict := TRUE;
    ELSE
      -- Drop non-RESTRICT or redundant duplicate single-column FKs
      EXECUTE format('ALTER TABLE public.transactions DROP CONSTRAINT %I', v_fk.conname);
    END IF;
  END LOOP;

  IF NOT v_has_restrict THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_provider_id_fkey
      FOREIGN KEY (provider_id)
      REFERENCES public.providers(id)
      ON DELETE RESTRICT;
  END IF;
END;
$$;

-- 2. Harden campaigns.preferred_provider_id single-column FK(s) to ON DELETE RESTRICT
DO $$
DECLARE
  v_fk RECORD;
  v_has_restrict BOOLEAN := FALSE;
BEGIN
  FOR v_fk IN
    SELECT c.conname, c.confdeltype
    FROM pg_constraint c
    JOIN pg_attribute a
      ON a.attrelid = c.conrelid
     AND a.attnum = c.conkey[1]
    WHERE c.conrelid = 'public.campaigns'::regclass
      AND c.confrelid = 'public.providers'::regclass
      AND c.contype = 'f'
      AND array_length(c.conkey, 1) = 1
      AND a.attname = 'preferred_provider_id'
    ORDER BY (c.confdeltype = 'r') DESC, c.conname ASC
  LOOP
    IF v_fk.confdeltype = 'r' AND NOT v_has_restrict THEN
      -- Keep one existing ON DELETE RESTRICT FK intact
      v_has_restrict := TRUE;
    ELSE
      -- Drop non-RESTRICT or redundant duplicate single-column FKs
      EXECUTE format('ALTER TABLE public.campaigns DROP CONSTRAINT %I', v_fk.conname);
    END IF;
  END LOOP;

  IF NOT v_has_restrict THEN
    ALTER TABLE public.campaigns
      ADD CONSTRAINT campaigns_preferred_provider_id_fkey
      FOREIGN KEY (preferred_provider_id)
      REFERENCES public.providers(id)
      ON DELETE RESTRICT;
  END IF;
END;
$$;

-- 3. Trigger: Prevent changing providers.currency once linked transactions exist
--    Explicitly acquires FOR UPDATE on the provider row BEFORE running the EXISTS
--    query. Under PostgreSQL READ COMMITTED, the EXISTS SPI statement takes a fresh
--    snapshot AFTER FOR UPDATE is obtained, guaranteeing visibility of every
--    transaction committed prior to lock acquisition.
CREATE OR REPLACE FUNCTION public.prevent_provider_currency_change_with_transactions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF upper(btrim(COALESCE(NEW.currency, ''))) IS DISTINCT FROM upper(btrim(COALESCE(OLD.currency, ''))) THEN
    -- Acquire conflicting row lock BEFORE checking existing transactions
    PERFORM 1
    FROM public.providers
    WHERE id = OLD.id
    FOR UPDATE;

    -- Fresh READ COMMITTED snapshot taken after FOR UPDATE lock is held
    IF EXISTS (
      SELECT 1
      FROM public.transactions
      WHERE provider_id = OLD.id
    ) THEN
      RAISE EXCEPTION 'Cannot change provider currency from % to % because linked financial transactions exist',
        upper(btrim(COALESCE(OLD.currency, ''))),
        upper(btrim(COALESCE(NEW.currency, '')))
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_providers_prevent_currency_change ON public.providers;
CREATE TRIGGER trg_providers_prevent_currency_change
  BEFORE UPDATE OF currency ON public.providers
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_provider_currency_change_with_transactions();

-- 4. Trigger: Acquire FOR SHARE lock on referenced provider and enforce currency match
--    FOR SHARE conflicts with FOR UPDATE (from trg_providers_prevent_currency_change),
--    strictly serializing all direct INSERT paths as well as RPC calls. If the provider
--    row is missing, returns NEW so the FOREIGN KEY constraint rejects it cleanly.
CREATE OR REPLACE FUNCTION public.lock_provider_on_transaction_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_provider_currency TEXT;
BEGIN
  IF NEW.provider_id IS NOT NULL THEN
    SELECT currency
    INTO v_provider_currency
    FROM public.providers
    WHERE id = NEW.provider_id
    FOR SHARE;

    IF FOUND
       AND upper(btrim(COALESCE(v_provider_currency, '')))
           IS DISTINCT FROM upper(btrim(COALESCE(NEW.currency, ''))) THEN
      RAISE EXCEPTION 'Transaction currency (%) does not match provider currency (%)',
        upper(btrim(COALESCE(NEW.currency, ''))),
        upper(btrim(COALESCE(v_provider_currency, '')))
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_lock_provider_on_insert ON public.transactions;
CREATE TRIGGER trg_transactions_lock_provider_on_insert
  BEFORE INSERT ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.lock_provider_on_transaction_insert();

-- 5. Least-privilege trigger function permissions
--    Trigger invocation does not require EXECUTE privilege for DML callers.
REVOKE ALL ON FUNCTION public.prevent_provider_currency_change_with_transactions() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lock_provider_on_transaction_insert() FROM PUBLIC, anon, authenticated;
