-- ============================================================================
-- NEXORA — Duplicate Transaction Reference Code Protection (Idempotent)
-- Enforces uniqueness on non-empty reference_code per owner_id (case-insensitive,
-- trimmed) to safely prevent simultaneous duplicate submissions at the database
-- layer, while preserving legitimate transactions with NULL/empty reference codes.
--
-- IMPORTANT:
--   - Do NOT alter or delete existing records.
--   - Before applying in Supabase SQL Editor, run the read-only pre-flight query
--     to confirm zero existing duplicate reference codes exist.
-- ============================================================================

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_owner_reference_unique
  ON public.transactions (owner_id, lower(btrim(reference_code)))
  WHERE reference_code IS NOT NULL AND btrim(reference_code) <> '';
