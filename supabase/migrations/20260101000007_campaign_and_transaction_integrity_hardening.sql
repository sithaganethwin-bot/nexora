-- ============================================================================
-- NEXORA — Campaign Financial Integrity & Transaction Ledger Immutability
-- Migration Order: Run AFTER 20260101000006_provider_integrity_hardening.sql
--
-- Protections enforced at the PostgreSQL layer:
--   A. TRANSACTION LEDGER IMMUTABILITY
--      1. Upgrades `record_manual_transaction` and `delete_manual_transaction`
--         to `SECURITY DEFINER` with `SET search_path = pg_catalog, pg_temp`
--         (placing `pg_temp` last and omitting `public`, since every table and
--         helper call in both functions is explicitly schema-qualified) and
--         explicit `postgres` ownership while preserving their exact signatures,
--         bodies, `auth.uid()` + `is_workspace_owner()` checks, and per-query
--         `owner_id = v_owner_id` scoping.
--      2. Revokes direct `INSERT`, `UPDATE`, `DELETE` on `public.transactions`
--         from `PUBLIC`, `anon`, and `authenticated` (preserving `SELECT` and
--         `owner_select_transactions` for `authenticated`; leaving `service_role`
--         and `postgres` untouched).
--      3. Drops `owner_insert_transactions`, `owner_update_transactions`, and
--         `owner_delete_transactions` RLS policies (defense in depth).
--      4. Adds a `BEFORE UPDATE` immutability trigger on `public.transactions`
--         blocking in-place mutations to `id` and all financial, ownership,
--         association, delta, reference, and timestamp columns during normal
--         privileged operations (only `description` may be updated by a
--         privileged role; note that PostgreSQL superusers can always disable
--         triggers).
--
--   B. CAMPAIGN FINANCIAL INTEGRITY
--      1. Hardens `transactions.campaign_id` single-column FK to `ON DELETE RESTRICT`
--         with strict pre-checks: fails safely if duplicate matching FKs or
--         unexpected FK attributes (`ON UPDATE`, `MATCH`, `DEFERRABLE`,
--         `INITIALLY DEFERRED`, unvalidated, or unexpected `ON DELETE` rule)
--         are detected.
--      2. Adds `BEFORE UPDATE OF currency` trigger on `public.campaigns` that
--         acquires `FOR UPDATE` on the campaign row BEFORE checking `EXISTS`
--         against `public.transactions`, rejecting currency changes with 22023.
--      3. Adds `BEFORE INSERT` trigger on `public.transactions`
--         (`trg_transactions_verify_campaign_on_insert`, sorting alphabetically
--         AFTER `trg_transactions_lock_provider_on_insert`) that acquires
--         `FOR SHARE` on the referenced campaign and enforces currency match.
--      4. Revokes `EXECUTE` on all new trigger functions from `PUBLIC`, `anon`,
--         and `authenticated`.
--
-- Safety:
--   - Non-destructive & idempotent; never modifies or deletes existing rows.
--   - Preserves all existing columns, data, indexes, and unrelated constraints.
-- ============================================================================

-- ============================================================================
-- SECTION A: TRANSACTION LEDGER IMMUTABILITY
-- ============================================================================

-- A.1. Upgrade atomic transaction RPCs to SECURITY DEFINER with hardened
--      search_path (`pg_catalog, pg_temp` prevents both `pg_temp` and `public`
--      object shadowing; all objects in both bodies are schema-qualified).
ALTER FUNCTION public.record_manual_transaction(
  TEXT,
  NUMERIC,
  TEXT,
  UUID,
  UUID,
  TEXT,
  TEXT,
  TIMESTAMPTZ,
  BOOLEAN
)
  OWNER TO postgres;

ALTER FUNCTION public.record_manual_transaction(
  TEXT,
  NUMERIC,
  TEXT,
  UUID,
  UUID,
  TEXT,
  TEXT,
  TIMESTAMPTZ,
  BOOLEAN
)
  SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp;

ALTER FUNCTION public.delete_manual_transaction(UUID)
  OWNER TO postgres;

ALTER FUNCTION public.delete_manual_transaction(UUID)
  SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp;

-- A.2. Re-assert least-privilege RPC execution grants
REVOKE ALL ON FUNCTION public.record_manual_transaction(
  TEXT,
  NUMERIC,
  TEXT,
  UUID,
  UUID,
  TEXT,
  TEXT,
  TIMESTAMPTZ,
  BOOLEAN
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.record_manual_transaction(
  TEXT,
  NUMERIC,
  TEXT,
  UUID,
  UUID,
  TEXT,
  TEXT,
  TIMESTAMPTZ,
  BOOLEAN
) TO authenticated;

REVOKE ALL ON FUNCTION public.delete_manual_transaction(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_manual_transaction(UUID) TO authenticated;

-- A.3. Revoke table-level and column-level privileges on public.transactions:
--      - PUBLIC & anon: revoke SELECT, INSERT, UPDATE, DELETE (table) and
--        SELECT, INSERT, UPDATE (every non-dropped column).
--      - authenticated: revoke INSERT, UPDATE, DELETE (table) and INSERT,
--        UPDATE (every non-dropped column); preserve SELECT and
--        owner_select_transactions.
--      - service_role & postgres: untouched.
REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE public.transactions FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.transactions FROM authenticated;

DO $$
DECLARE
  v_col RECORD;
BEGIN
  FOR v_col IN
    SELECT attname
    FROM pg_catalog.pg_attribute
    WHERE attrelid = 'public.transactions'::regclass
      AND attnum > 0
      AND NOT attisdropped
    ORDER BY attnum
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE SELECT (%I), INSERT (%I), UPDATE (%I) ON TABLE public.transactions FROM PUBLIC, anon',
      v_col.attname,
      v_col.attname,
      v_col.attname
    );
    EXECUTE pg_catalog.format(
      'REVOKE INSERT (%I), UPDATE (%I) ON TABLE public.transactions FROM authenticated',
      v_col.attname,
      v_col.attname
    );
  END LOOP;
END;
$$;

GRANT SELECT ON TABLE public.transactions TO authenticated;

DROP POLICY IF EXISTS "owner_insert_transactions" ON public.transactions;
DROP POLICY IF EXISTS "owner_update_transactions" ON public.transactions;
DROP POLICY IF EXISTS "owner_delete_transactions" ON public.transactions;

-- A.4. Defense-in-depth ledger immutability trigger on public.transactions
--      Blocks in-place mutation of `id` and every financial, ownership,
--      association, delta, reference, and timestamp column during normal
--      privileged operations. Only `description` is intentionally mutable by
--      a privileged role. (Does not claim protection against superusers who
--      explicitly disable triggers or set session_replication_role = replica.)
CREATE OR REPLACE FUNCTION public.prevent_transaction_financial_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.provider_id IS DISTINCT FROM OLD.provider_id
     OR NEW.campaign_id IS DISTINCT FROM OLD.campaign_id
     OR NEW.type IS DISTINCT FROM OLD.type
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.verification_source IS DISTINCT FROM OLD.verification_source
     OR NEW.applied_to_provider_balance IS DISTINCT FROM OLD.applied_to_provider_balance
     OR NEW.applied_provider_balance_delta IS DISTINCT FROM OLD.applied_provider_balance_delta
     OR NEW.applied_to_campaign_spend IS DISTINCT FROM OLD.applied_to_campaign_spend
     OR NEW.applied_campaign_spend_delta IS DISTINCT FROM OLD.applied_campaign_spend_delta
     OR NEW.reference_code IS DISTINCT FROM OLD.reference_code
     OR NEW.occurred_at IS DISTINCT FROM OLD.occurred_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Financial transaction ledger records are immutable and cannot be updated in place'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_prevent_financial_update ON public.transactions;
CREATE TRIGGER trg_transactions_prevent_financial_update
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_transaction_financial_update();

-- ============================================================================
-- SECTION B: CAMPAIGN FINANCIAL INTEGRITY
-- ============================================================================

-- B.1. Harden transactions.campaign_id single-column FK to ON DELETE RESTRICT
--      Fails safely if duplicate matching FKs or unexpected constraint
--      attributes are present rather than silently dropping constraints.
DO $$
DECLARE
  v_fk_count INTEGER := 0;
  v_fk RECORD;
BEGIN
  SELECT pg_catalog.count(*)
  INTO v_fk_count
  FROM pg_catalog.pg_constraint c
  JOIN pg_catalog.pg_attribute src
    ON src.attrelid = c.conrelid
   AND src.attnum = c.conkey[1]
  JOIN pg_catalog.pg_attribute dst
    ON dst.attrelid = c.confrelid
   AND dst.attnum = c.confkey[1]
  WHERE c.conrelid = 'public.transactions'::regclass
    AND c.confrelid = 'public.campaigns'::regclass
    AND c.contype = 'f'
    AND pg_catalog.array_length(c.conkey, 1) = 1
    AND pg_catalog.array_length(c.confkey, 1) = 1
    AND src.attname = 'campaign_id'
    AND dst.attname = 'id';

  IF v_fk_count > 1 THEN
    RAISE EXCEPTION 'Unexpected multiple foreign keys (%) found on public.transactions(campaign_id) -> public.campaigns(id); aborting instead of silently dropping constraints',
      v_fk_count
      USING ERRCODE = 'P0001';
  END IF;

  IF v_fk_count = 1 THEN
    SELECT
      c.conname,
      c.confdeltype,
      c.confupdtype,
      c.confmatchtype,
      c.condeferrable,
      c.condeferred,
      c.convalidated
    INTO v_fk
    FROM pg_catalog.pg_constraint c
    JOIN pg_catalog.pg_attribute src
      ON src.attrelid = c.conrelid
     AND src.attnum = c.conkey[1]
    JOIN pg_catalog.pg_attribute dst
      ON dst.attrelid = c.confrelid
     AND dst.attnum = c.confkey[1]
    WHERE c.conrelid = 'public.transactions'::regclass
      AND c.confrelid = 'public.campaigns'::regclass
      AND c.contype = 'f'
      AND pg_catalog.array_length(c.conkey, 1) = 1
      AND pg_catalog.array_length(c.confkey, 1) = 1
      AND src.attname = 'campaign_id'
      AND dst.attname = 'id';

    IF v_fk.confupdtype <> 'a'
       OR v_fk.confmatchtype <> 's'
       OR v_fk.condeferrable IS TRUE
       OR v_fk.condeferred IS TRUE
       OR v_fk.convalidated IS NOT TRUE THEN
      RAISE EXCEPTION 'Foreign key % on public.transactions(campaign_id) has unexpected attributes (updtype=%, matchtype=%, deferrable=%, deferred=%, validated=%); aborting safely',
        v_fk.conname,
        v_fk.confupdtype,
        v_fk.confmatchtype,
        v_fk.condeferrable,
        v_fk.condeferred,
        v_fk.convalidated
        USING ERRCODE = 'P0001';
    END IF;

    IF v_fk.confdeltype = 'r' THEN
      -- Already hardened to ON DELETE RESTRICT with standard validated attributes
      RETURN;
    ELSIF v_fk.confdeltype = 'n' THEN
      -- Expected original ON DELETE SET NULL FK from Migration 0000: replace safely
      EXECUTE pg_catalog.format(
        'ALTER TABLE public.transactions DROP CONSTRAINT %I',
        v_fk.conname
      );
    ELSE
      RAISE EXCEPTION 'Foreign key % on public.transactions(campaign_id) has unexpected ON DELETE action (%); aborting safely',
        v_fk.conname,
        v_fk.confdeltype
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  ALTER TABLE public.transactions
    ADD CONSTRAINT transactions_campaign_id_fkey
    FOREIGN KEY (campaign_id)
    REFERENCES public.campaigns(id)
    ON DELETE RESTRICT;
END;
$$;

-- B.2. Trigger: Prevent changing campaigns.currency once linked transactions exist
--      Explicitly acquires FOR UPDATE on the campaign row BEFORE running EXISTS
--      against public.transactions (fresh READ COMMITTED snapshot post-lock).
CREATE OR REPLACE FUNCTION public.prevent_campaign_currency_change_with_transactions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF pg_catalog.upper(pg_catalog.btrim(COALESCE(NEW.currency, '')))
     IS DISTINCT FROM pg_catalog.upper(pg_catalog.btrim(COALESCE(OLD.currency, ''))) THEN
    -- Acquire conflicting row lock BEFORE checking existing transactions
    PERFORM 1
    FROM public.campaigns
    WHERE id = OLD.id
    FOR UPDATE;

    -- Fresh READ COMMITTED snapshot taken after FOR UPDATE lock is held
    IF EXISTS (
      SELECT 1
      FROM public.transactions
      WHERE campaign_id = OLD.id
    ) THEN
      RAISE EXCEPTION 'Cannot change campaign currency from % to % because linked financial transactions exist',
        pg_catalog.upper(pg_catalog.btrim(COALESCE(OLD.currency, ''))),
        pg_catalog.upper(pg_catalog.btrim(COALESCE(NEW.currency, '')))
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_campaigns_prevent_currency_change ON public.campaigns;
CREATE TRIGGER trg_campaigns_prevent_currency_change
  BEFORE UPDATE OF currency ON public.campaigns
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_campaign_currency_change_with_transactions();

-- B.3. Trigger: Acquire FOR SHARE lock on referenced campaign and enforce currency match
--      Named `trg_transactions_verify_campaign_on_insert` so PostgreSQL fires it
--      alphabetically AFTER `trg_transactions_lock_provider_on_insert`, preserving
--      the providers -> campaigns lock order across all insert paths.
--      If the campaign row is missing, returns NEW so the FK rejects it cleanly.
CREATE OR REPLACE FUNCTION public.verify_campaign_on_transaction_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_campaign_currency TEXT;
BEGIN
  IF NEW.campaign_id IS NOT NULL THEN
    SELECT currency
    INTO v_campaign_currency
    FROM public.campaigns
    WHERE id = NEW.campaign_id
    FOR SHARE;

    IF FOUND
       AND pg_catalog.upper(pg_catalog.btrim(COALESCE(v_campaign_currency, '')))
           IS DISTINCT FROM pg_catalog.upper(pg_catalog.btrim(COALESCE(NEW.currency, ''))) THEN
      RAISE EXCEPTION 'Transaction currency (%) does not match campaign currency (%)',
        pg_catalog.upper(pg_catalog.btrim(COALESCE(NEW.currency, ''))),
        pg_catalog.upper(pg_catalog.btrim(COALESCE(v_campaign_currency, '')))
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_verify_campaign_on_insert ON public.transactions;
CREATE TRIGGER trg_transactions_verify_campaign_on_insert
  BEFORE INSERT ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.verify_campaign_on_transaction_insert();

-- ============================================================================
-- SECTION C: LEAST-PRIVILEGE TRIGGER FUNCTION PERMISSIONS
-- ============================================================================
-- Trigger invocation does not require EXECUTE privilege for DML callers.
REVOKE ALL ON FUNCTION public.prevent_transaction_financial_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_campaign_currency_change_with_transactions() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_campaign_on_transaction_insert() FROM PUBLIC, anon, authenticated;
