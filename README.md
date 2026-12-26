# NEXORA — Personal Multi-Provider Campaign Management Dashboard

Private, single-owner SaaS dashboard for managing legitimate multi-provider advertising campaigns, Sri Lanka (`LK`) and Foreign audiences, unified service catalogues, provider cost comparisons, financial transactions, and analytics.

## Tech Stack
- **Frontend:** Next.js 15 (App Router), TypeScript, Tailwind CSS v4, Radix / shadcn-style UI, Lucide Icons, Recharts
- **Backend & Database:** Next.js Server Actions, Supabase PostgreSQL, Supabase SSR Auth, Row Level Security (RLS)
- **Validation & Security:** Zod, Server-side AES-256-GCM encryption for external provider API credentials

## Setup Instructions

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and set:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-side only)
   - `NEXORA_OWNER_EMAIL` (locks login to your single private owner email)
   - `NEXORA_ENCRYPTION_KEY` (generate via `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)

3. **Apply the Supabase SQL migration:**
   Run `supabase/migrations/20260101000000_initial_schema.sql` in your Supabase SQL Editor (or via Supabase CLI).

4. **Create your single owner account:**
   In Supabase Dashboard → Authentication → Users, disable public signups and create your private owner email/password account.

5. **Run locally:**
   ```bash
   npm run dev
   ```

## Modular Provider Adapters
Located in `src/lib/providers/`:
- `types.ts` — Shared adapter interface & Zod schemas
- `http-client.ts` — Timeout, 429 rate-limit, auth error & network error handling
- `provider-a.ts` — Bearer REST JSON adapter
- `provider-b.ts` — `X-API-Key` envelope adapter
- `provider-c.ts` — Key + Secret HMAC-SHA256 adapter
- `index.ts` — Adapter registry
