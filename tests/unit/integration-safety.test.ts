import { describe, expect, it } from "vitest";
import {
  parseEnvFileContent,
  validateTestEnvironment,
} from "../../tests/integration/helpers/client";

const VALID_TEST_ENV = {
  TEST_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  TEST_SUPABASE_EXPECTED_REF: "abcdefghijklmnopqrst",
  TEST_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_only_key_12345",
  TEST_SUPABASE_PRODUCTION_REF: "zzzzzzzzzzzzzzzzzzzz",
  TEST_SUPABASE_OWNER_EMAIL: "owner-test@nexora.invalid",
  TEST_SUPABASE_OWNER_PASSWORD: "StrongTestPassword!1",
  TEST_SUPABASE_NON_OWNER_EMAIL: "non-owner-test@nexora.invalid",
  TEST_SUPABASE_NON_OWNER_PASSWORD: "StrongTestPassword!2",
};

describe("Stage 2 Integration Safety Guard (zero-DB unit tests)", () => {
  it("accepts a valid isolated test environment configuration", () => {
    const cfg = validateTestEnvironment(VALID_TEST_ENV, {});
    expect(cfg.url).toBe("https://abcdefghijklmnopqrst.supabase.co");
    expect(cfg.expectedRef).toBe("abcdefghijklmnopqrst");
  });

  it("rejects missing TEST_SUPABASE_PRODUCTION_REF", () => {
    const withoutProdRef = { ...VALID_TEST_ENV };
    delete (withoutProdRef as Partial<typeof VALID_TEST_ENV>).TEST_SUPABASE_PRODUCTION_REF;
    expect(() => validateTestEnvironment(withoutProdRef, {})).toThrow(
      /TEST_SUPABASE_PRODUCTION_REF/i
    );
  });

  it("rejects placeholder values in test or production refs", () => {
    expect(() =>
      validateTestEnvironment({
        ...VALID_TEST_ENV,
        TEST_SUPABASE_EXPECTED_REF: "your-isolated-test-project-ref",
        TEST_SUPABASE_URL: "https://your-isolated-test-project-ref.supabase.co",
      })
    ).toThrow(/Placeholder values detected/i);

    expect(() =>
      validateTestEnvironment({
        ...VALID_TEST_ENV,
        TEST_SUPABASE_PRODUCTION_REF: "replace_with_prod_project_ref_to_block",
      })
    ).toThrow(/Placeholder values detected/i);
  });

  it("rejects malformed TEST_SUPABASE_PRODUCTION_REF (must be 20 lowercase alphanumeric chars)", () => {
    expect(() =>
      validateTestEnvironment({
        ...VALID_TEST_ENV,
        TEST_SUPABASE_PRODUCTION_REF: "too-short",
      })
    ).toThrow(/TEST_SUPABASE_PRODUCTION_REF must be a valid 20-character/i);
  });

  it("rejects URL hostname mismatch, non-HTTPS, custom ports, paths, query strings, and fragments", () => {
    for (const badUrl of [
      "https://differentref12345678.supabase.co",
      "http://abcdefghijklmnopqrst.supabase.co",
      "https://abcdefghijklmnopqrst.supabase.co:8443",
      "https://abcdefghijklmnopqrst.supabase.co/rest/v1",
      "https://abcdefghijklmnopqrst.supabase.co/?foo=bar",
      "https://abcdefghijklmnopqrst.supabase.co/#section",
      "https://user:pass@abcdefghijklmnopqrst.supabase.co",
    ]) {
      expect(() =>
        validateTestEnvironment({
          ...VALID_TEST_ENV,
          TEST_SUPABASE_URL: badUrl,
        })
      ).toThrow(/TEST_SUPABASE_URL must be strictly https:\/\//i);
    }
  });

  it("rejects when TEST_SUPABASE_EXPECTED_REF matches TEST_SUPABASE_PRODUCTION_REF", () => {
    expect(() =>
      validateTestEnvironment({
        ...VALID_TEST_ENV,
        TEST_SUPABASE_PRODUCTION_REF: "abcdefghijklmnopqrst",
      })
    ).toThrow(/Refusing to run against production/i);
  });

  it("rejects when TEST_SUPABASE_URL matches ambient NEXT_PUBLIC_SUPABASE_URL", () => {
    expect(() =>
      validateTestEnvironment(VALID_TEST_ENV, {
        NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
      })
    ).toThrow(/matches NEXT_PUBLIC_SUPABASE_URL/i);
  });

  it("rejects sb_secret_ keys and JWT service_role keys", () => {
    expect(() =>
      validateTestEnvironment({
        ...VALID_TEST_ENV,
        TEST_SUPABASE_PUBLISHABLE_KEY: "sb_secret_forbidden_key",
      })
    ).toThrow(/service_role \/ secret keys are strictly forbidden/i);

    const header = Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url");
    const fakeServiceJwt = `${header}.${payload}.signature`;

    expect(() =>
      validateTestEnvironment({
        ...VALID_TEST_ENV,
        TEST_SUPABASE_PUBLISHABLE_KEY: fakeServiceJwt,
      })
    ).toThrow(/service_role \/ secret keys are strictly forbidden/i);
  });

  it("parseEnvFileContent only reads TEST_SUPABASE_* variables and ignores NEXT_PUBLIC_*", () => {
    const parsed = parseEnvFileContent(`
      NEXT_PUBLIC_SUPABASE_URL=https://should-be-ignored.supabase.co
      SUPABASE_SERVICE_ROLE_KEY=should-be-ignored
      TEST_SUPABASE_EXPECTED_REF=abcdefghijklmnopqrst
    `);

    expect(parsed).toEqual({
      TEST_SUPABASE_EXPECTED_REF: "abcdefghijklmnopqrst",
    });
  });
});
