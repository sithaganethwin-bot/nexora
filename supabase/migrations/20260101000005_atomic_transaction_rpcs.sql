-- ============================================================================
-- NEXORA — Atomic Manual Transaction Recording & Deletion RPCs (Exact Delta Edition)
-- Migration Order: Run AFTER 20260101000004_transactions_reference_unique_index.sql
--
-- Financial Integrity Guarantees:
--   1. Exact Delta Tracking:
--      Stores `applied_provider_balance_delta` and `applied_campaign_spend_delta`
--      (the exact signed delta actually applied on insert) so reversals restore
--      the exact amount — never over-reversing a clamped expense and never
--      silently clamping a reversal to zero.
--   2. Strict Manual-Only Deletion:
--      `delete_manual_transaction` explicitly rejects and rolls back any attempt
--      to delete a record where `verification_source <> 'manual'`.
--   3. API Sync Protection:
--      Refuses (and rolls back) provider balance reversal if the provider's
--      balance is currently `api_verified` or was API-synced at/after the
--      transaction's `created_at` timestamp.
--   4. Atomic Rollback & Row Locking:
--      SECURITY INVOKER, explicit `auth.uid()` + `is_workspace_owner()` checks,
--      deterministic `FOR UPDATE` locking (providers -> campaigns), single ACID
--      transaction per RPC.
--   5. Safe Legacy Handling:
--      Pre-existing rows default to FALSE / 0 deltas so no speculative reversals
--      or fabricated historical deltas occur.
-- ============================================================================

-- 1. Add exact delta and side-effect tracking columns to public.transactions
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS applied_to_provider_balance BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS applied_provider_balance_delta NUMERIC(14, 4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS applied_to_campaign_spend BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS applied_campaign_spend_delta NUMERIC(14, 2) NOT NULL DEFAULT 0;

-- 2. Atomic Manual Transaction Recording RPC
CREATE OR REPLACE FUNCTION public.record_manual_transaction(
  p_type TEXT,
  p_amount NUMERIC,
  p_currency TEXT,
  p_provider_id UUID DEFAULT NULL,
  p_campaign_id UUID DEFAULT NULL,
  p_reference_code TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_occurred_at TIMESTAMPTZ DEFAULT NOW(),
  p_update_provider_balance BOOLEAN DEFAULT TRUE
)
RETURNS TABLE (
  transaction_id UUID,
  applied_to_provider_balance BOOLEAN,
  applied_to_campaign_spend BOOLEAN
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_owner_id UUID := auth.uid();
  v_currency TEXT := upper(btrim(COALESCE(p_currency, '')));
  v_ref TEXT := NULLIF(btrim(COALESCE(p_reference_code, '')), '');
  v_occurred_at TIMESTAMPTZ := COALESCE(p_occurred_at, NOW());
  v_amount NUMERIC(14, 2);
  v_tx_id UUID;
  v_provider RECORD;
  v_campaign RECORD;
  v_apply_provider BOOLEAN := FALSE;
  v_apply_campaign BOOLEAN := FALSE;
  v_prev_balance NUMERIC(14, 4) := 0;
  v_next_balance NUMERIC(14, 4) := 0;
  v_provider_delta NUMERIC(14, 4) := 0;
  v_campaign_delta NUMERIC(14, 2) := 0;
BEGIN
  -- Owner authentication & single-owner workspace verification
  IF v_owner_id IS NULL OR NOT public.is_workspace_owner() THEN
    RAISE EXCEPTION 'Unauthorized workspace owner' USING ERRCODE = '42501';
  END IF;

  -- Input validation
  IF p_type NOT IN ('top_up', 'campaign_expense', 'refund', 'adjustment') THEN
    RAISE EXCEPTION 'Invalid transaction type: %', p_type USING ERRCODE = '22023';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Transaction amount must be greater than 0' USING ERRCODE = '22023';
  END IF;

  IF p_amount <> round(p_amount, 2) THEN
    RAISE EXCEPTION 'Transaction amount cannot exceed 2 decimal places' USING ERRCODE = '22023';
  END IF;

  IF p_amount > 999999999999.99 THEN
    RAISE EXCEPTION 'Transaction amount exceeds maximum supported NUMERIC(14,2) range' USING ERRCODE = '22023';
  END IF;

  v_amount := p_amount;

  IF char_length(v_currency) <> 3 THEN
    RAISE EXCEPTION 'Currency must be a 3-letter ISO code' USING ERRCODE = '22023';
  END IF;

  -- Exact normalized duplicate reference check (no wildcard ILIKE)
  -- Concurrent races are enforced atomically by idx_transactions_owner_reference_unique (23505)
  IF v_ref IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.transactions
    WHERE owner_id = v_owner_id
      AND reference_code IS NOT NULL
      AND lower(btrim(reference_code)) = lower(v_ref)
  ) THEN
    RAISE EXCEPTION 'Duplicate reference code: %', v_ref USING ERRCODE = '23505';
  END IF;

  -- Deterministic row-level locking: lock provider first, then campaign
  IF p_provider_id IS NOT NULL THEN
    SELECT id, current_balance, currency
    INTO v_provider
    FROM public.providers
    WHERE id = p_provider_id
      AND owner_id = v_owner_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Provider not found or access denied' USING ERRCODE = 'P0002';
    END IF;

    IF COALESCE(p_update_provider_balance, TRUE)
       AND upper(v_provider.currency) = v_currency
       AND p_type IN ('top_up', 'refund', 'campaign_expense') THEN
      v_prev_balance := COALESCE(v_provider.current_balance, 0);

      IF p_type IN ('top_up', 'refund') THEN
        v_next_balance := v_prev_balance + v_amount;
      ELSIF p_type = 'campaign_expense' THEN
        v_next_balance := GREATEST(0, v_prev_balance - v_amount);
      END IF;

      -- Exact signed delta actually applied to providers.current_balance
      v_provider_delta := v_next_balance - v_prev_balance;
      v_apply_provider := (v_provider_delta <> 0);
    END IF;
  END IF;

  IF p_campaign_id IS NOT NULL THEN
    SELECT id, spent_amount, currency
    INTO v_campaign
    FROM public.campaigns
    WHERE id = p_campaign_id
      AND owner_id = v_owner_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Campaign not found or access denied' USING ERRCODE = 'P0002';
    END IF;

    IF p_type = 'campaign_expense' AND upper(v_campaign.currency) = v_currency THEN
      v_campaign_delta := v_amount;
      v_apply_campaign := (v_campaign_delta <> 0);
    END IF;
  END IF;

  -- Insert transaction with exact applied deltas (verification_source strictly 'manual')
  INSERT INTO public.transactions (
    owner_id,
    provider_id,
    campaign_id,
    type,
    amount,
    currency,
    verification_source,
    applied_to_provider_balance,
    applied_provider_balance_delta,
    applied_to_campaign_spend,
    applied_campaign_spend_delta,
    reference_code,
    description,
    occurred_at
  )
  VALUES (
    v_owner_id,
    p_provider_id,
    p_campaign_id,
    p_type,
    v_amount,
    v_currency,
    'manual',
    v_apply_provider,
    v_provider_delta,
    v_apply_campaign,
    v_campaign_delta,
    v_ref,
    NULLIF(btrim(COALESCE(p_description, '')), ''),
    v_occurred_at
  )
  RETURNING id INTO v_tx_id;

  -- Apply manual provider balance update & log inside the same transaction
  IF v_apply_provider THEN
    UPDATE public.providers
    SET current_balance = v_next_balance,
        balance_source = 'manual'
    WHERE id = v_provider.id
      AND owner_id = v_owner_id;

    INSERT INTO public.provider_balance_logs (
      owner_id,
      provider_id,
      previous_balance,
      recorded_balance,
      currency,
      source,
      status
    )
    VALUES (
      v_owner_id,
      v_provider.id,
      v_prev_balance,
      v_next_balance,
      v_currency,
      'manual',
      'success'
    );
  END IF;

  -- Apply campaign spent_amount increment inside the same transaction
  IF v_apply_campaign THEN
    UPDATE public.campaigns
    SET spent_amount = COALESCE(spent_amount, 0) + v_campaign_delta
    WHERE id = v_campaign.id
      AND owner_id = v_owner_id;
  END IF;

  -- Audit log inside the same transaction
  INSERT INTO public.activity_logs (
    owner_id,
    entity_type,
    entity_id,
    action,
    severity,
    message,
    metadata
  )
  VALUES (
    v_owner_id,
    'transaction',
    v_tx_id,
    'transaction_' || p_type,
    'success',
    format(
      'Recorded manual %s of %s %s.',
      replace(p_type, '_', ' '),
      v_currency,
      to_char(v_amount, 'FM999999999990.00')
    ),
    jsonb_build_object(
      'currency', v_currency,
      'applied_to_provider_balance', v_apply_provider,
      'applied_provider_balance_delta', v_provider_delta,
      'applied_to_campaign_spend', v_apply_campaign,
      'applied_campaign_spend_delta', v_campaign_delta
    )
  );

  RETURN QUERY SELECT v_tx_id, v_apply_provider, v_apply_campaign;
END;
$$;

-- 3. Atomic Manual Transaction Deletion & Exact-Delta Reversal RPC
CREATE OR REPLACE FUNCTION public.delete_manual_transaction(
  p_transaction_id UUID
)
RETURNS TABLE (
  deleted_id UUID,
  reversed_provider_balance BOOLEAN,
  reversed_campaign_spend BOOLEAN
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_owner_id UUID := auth.uid();
  v_tx RECORD;
  v_provider RECORD;
  v_campaign RECORD;
  v_reversed_provider BOOLEAN := FALSE;
  v_reversed_campaign BOOLEAN := FALSE;
  v_prev_balance NUMERIC(14, 4);
  v_next_balance NUMERIC(14, 4);
  v_next_spent NUMERIC(14, 2);
BEGIN
  -- Owner authentication & single-owner workspace verification
  IF v_owner_id IS NULL OR NOT public.is_workspace_owner() THEN
    RAISE EXCEPTION 'Unauthorized workspace owner' USING ERRCODE = '42501';
  END IF;

  IF p_transaction_id IS NULL THEN
    RAISE EXCEPTION 'Transaction ID is required' USING ERRCODE = '22023';
  END IF;

  -- Delete and lock the target transaction atomically; concurrent retries get NOT FOUND.
  -- Any exception raised below rolls back this DELETE along with all updates.
  DELETE FROM public.transactions
  WHERE id = p_transaction_id
    AND owner_id = v_owner_id
  RETURNING
    id,
    type,
    amount,
    currency,
    provider_id,
    campaign_id,
    verification_source,
    applied_to_provider_balance,
    applied_provider_balance_delta,
    applied_to_campaign_spend,
    applied_campaign_spend_delta,
    created_at
  INTO v_tx;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found or already deleted' USING ERRCODE = 'P0002';
  END IF;

  -- Strict manual-only restriction: never allow deleting API-verified or NULL-source transactions
  IF v_tx.verification_source IS DISTINCT FROM 'manual' THEN
    RAISE EXCEPTION 'Cannot delete non-manual transaction (verification_source = %): only manual transactions may be deleted',
      v_tx.verification_source
      USING ERRCODE = '42501';
  END IF;

  -- 1. Exact Provider Balance Reversal (driven strictly by recorded delta)
  IF v_tx.applied_to_provider_balance IS TRUE OR v_tx.applied_provider_balance_delta <> 0 THEN
    IF v_tx.provider_id IS NULL THEN
      RAISE EXCEPTION 'Cannot delete transaction: provider reference is missing for a required balance reversal'
        USING ERRCODE = 'P0002';
    END IF;

    SELECT id, current_balance, currency, balance_source, last_balance_sync_at
    INTO v_provider
    FROM public.providers
    WHERE id = v_tx.provider_id
      AND owner_id = v_owner_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cannot delete transaction: linked provider record no longer exists or is inaccessible'
        USING ERRCODE = 'P0002';
    END IF;

    IF upper(v_provider.currency) <> upper(v_tx.currency) THEN
      RAISE EXCEPTION 'Cannot delete transaction: provider currency (%) no longer matches transaction currency (%)',
        upper(v_provider.currency), upper(v_tx.currency)
        USING ERRCODE = '22023';
    END IF;

    -- API Sync Guard: never blindly reverse an old manual delta against a newer API-verified balance
    IF v_provider.balance_source = 'api_verified'
       OR (v_provider.last_balance_sync_at IS NOT NULL AND v_provider.last_balance_sync_at >= v_tx.created_at) THEN
      RAISE EXCEPTION 'Cannot delete transaction: provider balance was synchronized via external API after this transaction was recorded. Reconcile using a manual adjustment instead.'
        USING ERRCODE = '22023';
    END IF;

    v_prev_balance := COALESCE(v_provider.current_balance, 0);
    v_next_balance := v_prev_balance - v_tx.applied_provider_balance_delta;

    -- Never silently clamp a reversal to zero
    IF v_next_balance < 0 THEN
      RAISE EXCEPTION 'Cannot delete transaction: reversing provider balance delta (%) from current balance (%) would produce a negative balance (%)',
        v_tx.applied_provider_balance_delta, v_prev_balance, v_next_balance
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.providers
    SET current_balance = v_next_balance,
        balance_source = 'manual'
    WHERE id = v_provider.id
      AND owner_id = v_owner_id;

    INSERT INTO public.provider_balance_logs (
      owner_id,
      provider_id,
      previous_balance,
      recorded_balance,
      currency,
      source,
      status
    )
    VALUES (
      v_owner_id,
      v_provider.id,
      v_prev_balance,
      v_next_balance,
      upper(v_tx.currency),
      'manual',
      'success'
    );

    v_reversed_provider := TRUE;
  END IF;

  -- 2. Exact Campaign Spend Reversal (driven strictly by recorded delta)
  IF v_tx.applied_to_campaign_spend IS TRUE OR v_tx.applied_campaign_spend_delta <> 0 THEN
    IF v_tx.campaign_id IS NULL THEN
      RAISE EXCEPTION 'Cannot delete transaction: campaign reference is missing for a required spend reversal'
        USING ERRCODE = 'P0002';
    END IF;

    SELECT id, spent_amount, currency
    INTO v_campaign
    FROM public.campaigns
    WHERE id = v_tx.campaign_id
      AND owner_id = v_owner_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cannot delete transaction: linked campaign record no longer exists or is inaccessible'
        USING ERRCODE = 'P0002';
    END IF;

    IF upper(v_campaign.currency) <> upper(v_tx.currency) THEN
      RAISE EXCEPTION 'Cannot delete transaction: campaign currency (%) no longer matches transaction currency (%)',
        upper(v_campaign.currency), upper(v_tx.currency)
        USING ERRCODE = '22023';
    END IF;

    v_next_spent := COALESCE(v_campaign.spent_amount, 0) - v_tx.applied_campaign_spend_delta;

    -- Never silently clamp a campaign spend reversal to zero
    IF v_next_spent < 0 THEN
      RAISE EXCEPTION 'Cannot delete transaction: reversing campaign spend delta (%) from current spent_amount (%) would produce a negative total (%)',
        v_tx.applied_campaign_spend_delta, COALESCE(v_campaign.spent_amount, 0), v_next_spent
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.campaigns
    SET spent_amount = v_next_spent
    WHERE id = v_campaign.id
      AND owner_id = v_owner_id;

    v_reversed_campaign := TRUE;
  END IF;

  -- Audit log inside the same transaction
  INSERT INTO public.activity_logs (
    owner_id,
    entity_type,
    entity_id,
    action,
    severity,
    message,
    metadata
  )
  VALUES (
    v_owner_id,
    'transaction',
    v_tx.id,
    'transaction_deleted',
    'warning',
    format(
      'Deleted manual %s of %s %s.',
      replace(v_tx.type, '_', ' '),
      upper(v_tx.currency),
      to_char(v_tx.amount, 'FM999999999990.00')
    ),
    jsonb_build_object(
      'reversed_provider_balance', v_reversed_provider,
      'reversed_provider_delta', -v_tx.applied_provider_balance_delta,
      'reversed_campaign_spend', v_reversed_campaign,
      'reversed_campaign_delta', -v_tx.applied_campaign_spend_delta
    )
  );

  RETURN QUERY SELECT v_tx.id, v_reversed_provider, v_reversed_campaign;
END;
$$;

-- 4. Least-privilege function execution grants
REVOKE ALL ON FUNCTION public.record_manual_transaction(
  TEXT, NUMERIC, TEXT, UUID, UUID, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.record_manual_transaction(
  TEXT, NUMERIC, TEXT, UUID, UUID, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN
) TO authenticated;

REVOKE ALL ON FUNCTION public.delete_manual_transaction(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_manual_transaction(UUID) TO authenticated;
