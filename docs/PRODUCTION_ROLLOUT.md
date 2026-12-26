# NEXORA — Production Rollout & Deployment Guide

> **Scope:** Private single-owner Personal Multi-Provider Campaign Management Dashboard (Next.js 15 App Router + Supabase PostgreSQL/Auth/RLS + Vercel).  
> **Database Status:** Migrations `0000`–`0008` **APPLIED & VERIFIED** on Production Supabase (and verified on `nexora-test-isolated` with 19/19 integration tests passing).  
> **Code & Security Status:** 77/77 unit tests, 19/19 isolated integration tests, `npm run typecheck`, and `npm run build` passing; auth callback redirect sanitization, health-endpoint error sanitization, and HTTP security headers (`next.config.ts`) complete.  
> **Safety Notice:** Never commit `.env.local` or `.env.test.local`. Never configure `SUPABASE_SERVICE_ROLE_KEY` in Vercel production unless a future server-only admin workflow explicitly requires it.

---

## 1. Production Database Migration Sequence (`0000`–`0008`) — COMPLETED & VERIFIED

All 9 migrations in `supabase/migrations/` (`0000`–`0008`) have been applied to Production Supabase as `postgres`.

### Verified Production Migration `0008` Results
- **Ownership & Security Mode:** `public.is_workspace_owner()`, `public.bootstrap_nexora_workspace(uuid)`, and `public.handle_new_auth_owner()` are all owned by `postgres`, `SECURITY DEFINER = true`, and configured with `search_path = pg_catalog, pg_temp`.
- **Verified `EXECUTE` Matrix:**
  - `bootstrap_nexora_workspace(uuid)`: `PUBLIC = false`, `anon = false`, `authenticated = false`, `postgres = true`
  - `handle_new_auth_owner()`: `PUBLIC = false`, `anon = false`, `authenticated = false`, `postgres = true`
  - `is_workspace_owner()`: `PUBLIC = false`, `anon = false`, `authenticated = true`, `postgres = true`
- **Auth Bootstrap Trigger:** `trg_nexora_bootstrap_owner` on `auth.users` confirmed intact and enabled (`'O'`).

| Order | File | Purpose | Data Loss / Downtime Risk |
| :---: | :--- | :--- | :--- |
| 0 | `20260101000000_initial_schema.sql` | `pgcrypto`, 9 domain tables, indexes, `updated_at` triggers, initial RLS | None (`IF NOT EXISTS`) |
| 1 | `20260101000001_private_owner_rls_hardening.sql` | Revoke `anon` in `public`, `workspace_owner` singleton, `is_workspace_owner()`, single-owner RLS, `providers_safe` view | None |
| 2 | `20260101000002_workspace_bootstrap_seed.sql` | `bootstrap_nexora_workspace(UUID)`, `trg_nexora_bootstrap_owner` on `auth.users` | None (`ON CONFLICT DO NOTHING`) |
| 3 | `20260101000003_authenticated_table_grants.sql` | Explicit `authenticated` DML grants on 9 domain tables + `SELECT` on `providers_safe` | None |
| 4 | `20260101000004_transactions_reference_unique_index.sql` | Partial unique index `idx_transactions_owner_reference_unique` | Fails safely if duplicate non-empty `reference_code` rows exist (no data altered) |
| 5 | `20260101000005_atomic_transaction_rpcs.sql` | Exact-delta columns on `transactions` + `record_manual_transaction` & `delete_manual_transaction` RPCs | None (`ADD COLUMN IF NOT EXISTS`, `DEFAULT FALSE / 0`) |
| 6 | `20260101000006_provider_integrity_hardening.sql` | `ON DELETE RESTRICT` on `transactions.provider_id` & `campaigns.preferred_provider_id`, provider currency/insert triggers | Brief `SHARE ROW EXCLUSIVE` table lock during FK swap; zero row edits |
| 7 | `20260101000007_campaign_and_transaction_integrity_hardening.sql` | `SECURITY DEFINER` (`pg_catalog, pg_temp`) RPCs, revoke `transactions` direct DML (table + column), ledger immutability trigger, `transactions.campaign_id ON DELETE RESTRICT`, campaign currency/insert triggers | Brief lock during FK swap; aborts safely (`P0001`) if unexpected FK state exists |
| 8 | `20260101000008_auth_and_owner_function_hardening.sql` | Hardens `is_workspace_owner()`, `bootstrap_nexora_workspace(UUID)`, and `handle_new_auth_owner()` to `OWNER TO postgres`, `SECURITY DEFINER`, `SET search_path = pg_catalog, pg_temp`, and least-privilege `EXECUTE` | None (metadata-only `ALTER FUNCTION` / `REVOKE` / `GRANT`; requires Migrations `0001` & `0002`) |

### Pre-Migration Production State Verification (Read-Only)
Before applying Migration `0008` (or confirming `0000`–`0007` parity) in Production SQL Editor, run:

```sql
-- Verify tables, views, RPCs, FKs, and trigger functions currently installed in production
SELECT relname, relkind, relrowsecurity
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v')
ORDER BY relkind, relname;

SELECT p.proname, pg_catalog.pg_get_userbyid(p.proowner) AS owner, p.prosecdef, p.proconfig
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'is_workspace_owner',
    'bootstrap_nexora_workspace',
    'handle_new_auth_owner',
    'record_manual_transaction',
    'delete_manual_transaction'
  )
ORDER BY p.proname;
```

### Post-Migration 0008 Verification (Read-Only)
After running `20260101000008_auth_and_owner_function_hardening.sql` in Production SQL Editor:

```sql
SELECT
  p.proname,
  pg_catalog.pg_get_userbyid(p.proowner) AS owner,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config,
  EXISTS (
    SELECT 1
    FROM pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
    WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
  ) AS public_exec,
  pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_exec
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('is_workspace_owner', 'bootstrap_nexora_workspace', 'handle_new_auth_owner')
ORDER BY p.proname;
```

Expected: All 3 have `owner = 'postgres'`, `is_security_definer = true`, `function_config = '{"search_path=pg_catalog, pg_temp"}'`, `public_exec = false`, `anon_exec = false`, and `authenticated_exec = true` **only** for `is_workspace_owner`.

---

## 2. Production Environment Variable Reference

Every `process.env.*` reference in `src/` was audited:

| Variable | Required? | Scope | Used In | Purpose & Safe Configuration |
| :--- | :---: | :---: | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | **Required** | Browser + Server | `src/lib/supabase/config.ts`, `admin.ts` | Production Supabase Project URL (`https://<prod-ref>.supabase.co`). Must start with `https://`. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Required** | Browser + Server | `src/lib/supabase/config.ts` | Production Supabase **Publishable / Anon** key (supports both `sb_publishable_*` and legacy JWT `anon` keys). Never put `service_role` here. |
| `NEXORA_ENCRYPTION_KEY` | **Required for Provider Credentials** | **Server-Only** | `src/lib/crypto.ts` | 64-character hex string (32 bytes) used for AES-256-GCM encryption/decryption of external provider API keys & secrets. Generate with: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Back up securely in a password manager — losing it makes stored provider credentials undecryptable. |
| `NEXORA_OWNER_EMAIL` | **Strongly Recommended** | **Server-Only** | `src/lib/supabase/config.ts`, `src/app/(dashboard)/settings/page.tsx` | Exact lowercase email address of the single private workspace owner. Enforces app-layer lock in middleware, auth callback, sign-in, and Server Actions on top of DB `workspace_owner` RLS. |
| `SUPABASE_SERVICE_ROLE_KEY` | **DO NOT SET** | **Server-Only** | `src/lib/supabase/admin.ts` *(unused)* | Not called anywhere in NEXORA. Leave **unset** in Vercel production to minimize blast radius. |
| `NEXORA_ENABLE_MOCK_ADAPTERS` | **DO NOT SET (or `false`)** | **Server-Only** | `src/lib/providers/http-client.ts` | Automatically disabled whenever `NODE_ENV === "production"`, and mock sync writes are additionally blocked inside Server Actions. Leave unset in production. |

---

## 3. Vercel Deployment Guide

### Verified Compatibility
- **Framework:** Next.js `15.5.31` (App Router) with Middleware (`96.1 kB`, Edge-compatible `@supabase/ssr`) and 17 routes (15 dynamic SSR/API routes, 2 static routes `/login`, `/_not-found`).
- **Node APIs (`crypto`):** Used strictly in Node.js Server Actions (`src/lib/crypto.ts`, `src/actions/providers.ts`) — never imported into Client Components or Middleware.
- **`next.config.ts`:** `reactStrictMode: true`, `poweredByHeader: false`, `images: { unoptimized: true }`, plus HTTP security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`) — fully Vercel-compatible.

### Vercel Project Settings
- **Framework Preset:** Next.js
- **Root Directory:** `.` (project root containing `package.json`)
- **Install Command:** `npm ci` (or default `npm install`)
- **Build Command:** `npm run build` (`next build`)
- **Output Directory:** `.next` (default)
- **Node.js Version:** `20.x` or `22.x`
- **Production Environment Variables (set in Vercel → Project → Settings → Environment Variables → Production):**
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `NEXORA_ENCRYPTION_KEY`
  - `NEXORA_OWNER_EMAIL`

### Supabase Auth URL Configuration (Required Before Login Works on Production Domain)
In **Production Supabase Dashboard → Authentication → URL Configuration**:
1. Set **Site URL** to your production Vercel URL (e.g., `https://nexora.yourdomain.com`).
2. Add `https://nexora.yourdomain.com/auth/callback` to **Redirect URLs**.
3. Confirm **Authentication → Sign In / Providers → Allow new users to sign up** is **OFF**.

### Post-Deployment Verification Checklist
1. Open `https://<prod-domain>/` while signed out → verify automatic redirect to `/login`.
2. Visit `/signup` and `/register` → verify automatic redirect to `/login?error=registration_disabled`.
3. Sign in as the private workspace owner → verify redirect to `/` Dashboard with live Supabase metrics.
4. Visit `/settings` → verify all 3 readiness badges (`Supabase Project Connection`, `AES-256-GCM Credential Encryption`, `Single-Owner Email Lock`) show **Ready**.
5. Visit `GET /api/health/supabase` while authenticated → verify HTTP `200` `{ "status": "connected", "owner": "<your-email>" }`.
6. Visit `/providers`, `/audiences`, `/services`, `/campaigns`, `/transactions`, `/spending-analytics`, `/provider-performance`, `/activity-logs`, and `/api-configuration` → verify zero console errors and accurate data/empty states.

---

## 4. Backup & Rollback Plan

### A. Pre-Migration Database Backup
- **Supabase Pro Plan:** Trigger/verify a recent PITR or daily backup in **Database → Backups** before running any migration.
- **Supabase Free Plan (no automatic dashboard backups):** Export a logical schema + data backup locally via `pg_dump` (using the direct Postgres connection string from Supabase Settings → Database — never commit the dump file to Git):
  ```bash
  pg_dump --format=custom --no-owner --no-privileges "postgresql://postgres:<password>@db.<prod-ref>.supabase.co:5432/postgres" -f nexora-prod-pre-0008.dump
  ```

### B. Migration Rollback Considerations
- **Migration `0008` Rollback (Low Risk — Metadata Only):** Only alters `search_path`, ownership, and `EXECUTE` privileges on 3 functions. If an unexpected regression occurred, you can revert `search_path` and grants with `ALTER FUNCTION ... SET search_path = public;` and `GRANT EXECUTE ... TO PUBLIC;` without touching any table data.
- **Migrations `0005`–`0007` Rollback:** Never drop financial delta columns or weaken `ON DELETE RESTRICT` while live transactions exist. Roll back via full `pg_restore` from the pre-migration backup only if a severe schema issue occurred during initial rollout.

### C. Application Rollback (Vercel Instant Rollback)
1. Open **Vercel Dashboard → Project → Deployments**.
2. Locate the last known healthy Production deployment → click **⋯ → Instant Rollback**.
3. Verify `/login`, `/settings`, and `/api/health/supabase` return healthy responses.

### D. Environment Variable Recovery
- Store `NEXORA_ENCRYPTION_KEY` in an encrypted offline vault/password manager before deployment.
- **If `NEXORA_ENCRYPTION_KEY` is rotated or lost:** Existing `providers.encrypted_api_key` / `encrypted_api_secret` values cannot be decrypted; re-save each provider's API credentials via `/providers → Credentials` after setting the new key (no financial transactions or balances are lost).
- **If `NEXT_PUBLIC_SUPABASE_ANON_KEY` is rotated:** Update it in Vercel Production Env Vars and trigger a redeploy (since `NEXT_PUBLIC_*` variables are inlined at build time).

### E. Post-Deployment Incident Recovery Checklist
1. Check Vercel Runtime Logs for server-side `[NEXORA]` error diagnostics.
2. Check `/activity-logs` for recent error events.
3. Verify `/api/health/supabase` status (`200` connected vs. `401` auth vs. `503` env missing).
4. If an external provider API fails, disable the affected provider in `/providers` (preserving all financial and campaign history) rather than deleting it.
