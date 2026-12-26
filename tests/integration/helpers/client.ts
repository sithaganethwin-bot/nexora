import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface IntegrationTestConfig {
  url: string;
  expectedRef: string;
  publishableKey: string;
  ownerEmail: string;
  ownerPassword: string;
  nonOwnerEmail: string;
  nonOwnerPassword: string;
}

const SUPABASE_REF_REGEX = /^[a-z0-9]{20}$/;

function isServiceRoleKey(key: string): boolean {
  const trimmed = key.trim();
  if (trimmed.startsWith("sb_secret_")) {
    return true;
  }

  // Inspect JWT payload if key is a legacy JWT-format Supabase key
  const parts = trimmed.split(".");
  if (parts.length === 3) {
    try {
      const payloadJson = Buffer.from(parts[1], "base64url").toString("utf8");
      const payload = JSON.parse(payloadJson) as { role?: unknown };
      if (payload.role === "service_role") {
        return true;
      }
    } catch {
      // Non-JWT key format
    }
  }

  return false;
}

function containsPlaceholder(value: string): boolean {
  const lower = value.toLowerCase();
  return (
    lower.includes("replace_with") ||
    lower.includes("replace-with") ||
    lower.includes("your-isolated-test-project-ref")
  );
}

/**
 * Pure, zero-network safety validator for Stage 2 integration tests.
 * Must pass before ANY Supabase client is instantiated or network call is made.
 */
export function validateTestEnvironment(
  env: Record<string, string | undefined>,
  processEnv: Record<string, string | undefined> = {}
): IntegrationTestConfig {
  const url = env.TEST_SUPABASE_URL?.trim() ?? "";
  const expectedRef = env.TEST_SUPABASE_EXPECTED_REF?.trim().toLowerCase() ?? "";
  const publishableKey = env.TEST_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  const productionRef = env.TEST_SUPABASE_PRODUCTION_REF?.trim().toLowerCase() ?? "";
  const ownerEmail = env.TEST_SUPABASE_OWNER_EMAIL?.trim() ?? "";
  const ownerPassword = env.TEST_SUPABASE_OWNER_PASSWORD ?? "";
  const nonOwnerEmail = env.TEST_SUPABASE_NON_OWNER_EMAIL?.trim() ?? "";
  const nonOwnerPassword = env.TEST_SUPABASE_NON_OWNER_PASSWORD ?? "";

  if (!url || !expectedRef || !publishableKey || !productionRef) {
    throw new Error(
      "SAFETY ABORT: TEST_SUPABASE_URL, TEST_SUPABASE_EXPECTED_REF, TEST_SUPABASE_PRODUCTION_REF, and TEST_SUPABASE_PUBLISHABLE_KEY are all required in .env.test.local."
    );
  }

  if (
    !ownerEmail ||
    !ownerPassword ||
    !nonOwnerEmail ||
    !nonOwnerPassword
  ) {
    throw new Error(
      "SAFETY ABORT: TEST_SUPABASE_OWNER_* and TEST_SUPABASE_NON_OWNER_* credentials are required in .env.test.local."
    );
  }

  if (
    containsPlaceholder(url) ||
    containsPlaceholder(expectedRef) ||
    containsPlaceholder(productionRef) ||
    containsPlaceholder(publishableKey) ||
    containsPlaceholder(ownerPassword) ||
    containsPlaceholder(nonOwnerPassword)
  ) {
    throw new Error(
      "SAFETY ABORT: Placeholder values detected in .env.test.local. Configure real isolated test project values first."
    );
  }

  if (!SUPABASE_REF_REGEX.test(expectedRef)) {
    throw new Error(
      "SAFETY ABORT: TEST_SUPABASE_EXPECTED_REF must be a valid 20-character lowercase alphanumeric Supabase project ref."
    );
  }

  if (!SUPABASE_REF_REGEX.test(productionRef)) {
    throw new Error(
      "SAFETY ABORT: TEST_SUPABASE_PRODUCTION_REF must be a valid 20-character lowercase alphanumeric Supabase project ref."
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("SAFETY ABORT: TEST_SUPABASE_URL is not a valid URL.");
  }

  const expectedHostname = `${expectedRef}.supabase.co`;
  if (
    parsedUrl.protocol !== "https:" ||
    parsedUrl.hostname !== expectedHostname ||
    parsedUrl.host !== expectedHostname ||
    parsedUrl.port !== "" ||
    parsedUrl.pathname !== "/" ||
    parsedUrl.search !== "" ||
    parsedUrl.hash !== "" ||
    parsedUrl.username !== "" ||
    parsedUrl.password !== ""
  ) {
    throw new Error(
      `SAFETY ABORT: TEST_SUPABASE_URL must be strictly https://${expectedHostname} with no custom port, path, query string, fragment, or embedded credentials.`
    );
  }

  if (productionRef === expectedRef) {
    throw new Error(
      "SAFETY ABORT: TEST_SUPABASE_EXPECTED_REF matches TEST_SUPABASE_PRODUCTION_REF. Refusing to run against production."
    );
  }

  const ambientProdUrl = processEnv.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (ambientProdUrl) {
    try {
      const prodHost = new URL(ambientProdUrl).hostname.toLowerCase();
      if (prodHost === parsedUrl.hostname.toLowerCase()) {
        throw new Error(
          "SAFETY ABORT: TEST_SUPABASE_URL matches NEXT_PUBLIC_SUPABASE_URL. Refusing to run against production."
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("SAFETY ABORT:")) {
        throw err;
      }
    }
  }

  if (isServiceRoleKey(publishableKey)) {
    throw new Error(
      "SAFETY ABORT: service_role / secret keys are strictly forbidden in Stage 2 integration tests. Use the test project's publishable/anon key only."
    );
  }

  if (ownerEmail.toLowerCase() === nonOwnerEmail.toLowerCase()) {
    throw new Error(
      "SAFETY ABORT: TEST_SUPABASE_OWNER_EMAIL and TEST_SUPABASE_NON_OWNER_EMAIL must be distinct accounts."
    );
  }

  return {
    url: parsedUrl.origin,
    expectedRef,
    publishableKey,
    ownerEmail,
    ownerPassword,
    nonOwnerEmail,
    nonOwnerPassword,
  };
}

/**
 * Parses ONLY `.env.test.local` from the repository root.
 * Deliberately NEVER reads `.env` or `.env.local`.
 */
export function parseEnvFileContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!key.startsWith("TEST_SUPABASE_")) continue;
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

export function loadValidatedTestConfig(): IntegrationTestConfig {
  const envPath = path.resolve(process.cwd(), ".env.test.local");
  if (!fs.existsSync(envPath)) {
    throw new Error(
      "SAFETY ABORT: .env.test.local not found. Copy .env.test.local.example to .env.test.local for your isolated Supabase test project."
    );
  }

  const fileEnv = parseEnvFileContent(fs.readFileSync(envPath, "utf8"));
  return validateTestEnvironment(fileEnv, process.env);
}

export function createIsolatedAnonClient(
  config: IntegrationTestConfig
): SupabaseClient {
  return createClient(config.url, config.publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function createAuthenticatedTestClient(
  config: IntegrationTestConfig,
  role: "owner" | "non_owner"
): Promise<{ client: SupabaseClient; userId: string }> {
  const client = createIsolatedAnonClient(config);
  const email = role === "owner" ? config.ownerEmail : config.nonOwnerEmail;
  const password =
    role === "owner" ? config.ownerPassword : config.nonOwnerPassword;

  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    throw new Error(
      `Failed to sign in isolated test ${role} account: ${error?.message ?? "no user returned"}`
    );
  }

  return { client, userId: data.user.id };
}
