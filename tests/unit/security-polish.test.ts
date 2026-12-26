import { beforeEach, describe, expect, it, vi } from "vitest";
import { sanitizeRedirectPath } from "@/lib/security";
import nextConfig from "../../next.config";

const { mockCreateClient, mockGetAuthenticatedOwner, mockIsOwnerEmailAllowed } =
  vi.hoisted(() => ({
    mockCreateClient: vi.fn(),
    mockGetAuthenticatedOwner: vi.fn(),
    mockIsOwnerEmailAllowed: vi.fn(() => true),
  }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mockCreateClient,
  getAuthenticatedOwner: mockGetAuthenticatedOwner,
}));

vi.mock("@/lib/supabase/config", () => ({
  isOwnerEmailAllowed: mockIsOwnerEmailAllowed,
}));

import { GET as authCallbackGet } from "@/app/auth/callback/route";
import { GET as healthGet } from "@/app/api/health/supabase/route";

describe("Final production security polish (zero-DB)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsOwnerEmailAllowed.mockReturnValue(true);
  });

  describe("Auth callback redirect validation", () => {
    it("accepts safe same-origin relative paths", () => {
      expect(sanitizeRedirectPath("/")).toBe("/");
      expect(sanitizeRedirectPath("/campaigns")).toBe("/campaigns");
      expect(sanitizeRedirectPath("/transactions?tab=balances")).toBe(
        "/transactions?tab=balances"
      );
    });

    it("rejects protocol-relative paths, backslashes, external URLs, and control chars", () => {
      for (const bad of [
        null,
        undefined,
        "",
        "//evil.example",
        "///evil.example/path",
        "/\\evil.example",
        "https://evil.example/phish",
        "javascript:alert(1)",
        "/campaigns\r\nSet-Cookie: a=b",
      ]) {
        expect(sanitizeRedirectPath(bad)).toBe("/");
      }
    });

    it("redirects to safe root when auth callback receives //evil.example as next", async () => {
      mockCreateClient.mockResolvedValue({
        auth: {
          exchangeCodeForSession: vi.fn().mockResolvedValue({
            data: { user: { id: "owner-1", email: "owner@example.test" } },
            error: null,
          }),
          signOut: vi.fn(),
        },
      });

      const req = new Request(
        "https://nexora.example.test/auth/callback?code=valid-code&next=//evil.example"
      );
      const res = await authCallbackGet(req);

      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe("https://nexora.example.test/");
    });

    it("preserves safe relative next path after valid code exchange", async () => {
      mockCreateClient.mockResolvedValue({
        auth: {
          exchangeCodeForSession: vi.fn().mockResolvedValue({
            data: { user: { id: "owner-1", email: "owner@example.test" } },
            error: null,
          }),
          signOut: vi.fn(),
        },
      });

      const req = new Request(
        "https://nexora.example.test/auth/callback?code=valid-code&next=/providers"
      );
      const res = await authCallbackGet(req);

      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe(
        "https://nexora.example.test/providers"
      );
    });
  });

  describe("Supabase health endpoint sanitization", () => {
    it("never exposes raw Supabase/PostgreSQL error messages in 500 responses", async () => {
      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      mockGetAuthenticatedOwner.mockResolvedValue({
        configured: true,
        user: { id: "owner-1", email: "owner@example.test" },
        supabase: {
          from: vi.fn(() => ({
            select: vi.fn().mockResolvedValue({
              error: {
                code: "42501",
                message:
                  'permission denied for table "providers" on internal_schema',
              },
            }),
          })),
        },
      });

      const res = await healthGet();
      const body = (await res.json()) as { status: string; message: string };

      expect(res.status).toBe(500);
      expect(body).toEqual({
        status: "error",
        message: "Database health check failed.",
      });
      expect(body.message).not.toContain("permission denied");
      expect(body.message).not.toContain("internal_schema");
      expect(consoleErrorSpy).toHaveBeenCalled();
    });

    it("returns 200 connected when authenticated owner query succeeds", async () => {
      mockGetAuthenticatedOwner.mockResolvedValue({
        configured: true,
        user: { id: "owner-1", email: "owner@example.test" },
        supabase: {
          from: vi.fn(() => ({
            select: vi.fn().mockResolvedValue({ error: null }),
          })),
        },
      });

      const res = await healthGet();
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body).toEqual({
        status: "connected",
        owner: "owner@example.test",
      });
    });
  });

  describe("Next.js HTTP security headers", () => {
    it("configures X-Content-Type-Options, X-Frame-Options, Referrer-Policy, and Permissions-Policy", async () => {
      expect(typeof nextConfig.headers).toBe("function");
      const rules = await nextConfig.headers!();
      expect(rules).toHaveLength(1);
      expect(rules[0]?.source).toBe("/(.*)");

      const headerMap = new Map(
        (rules[0]?.headers ?? []).map((h) => [h.key, h.value])
      );
      expect(headerMap.get("X-Content-Type-Options")).toBe("nosniff");
      expect(headerMap.get("X-Frame-Options")).toBe("DENY");
      expect(headerMap.get("Referrer-Policy")).toBe(
        "strict-origin-when-cross-origin"
      );
      expect(headerMap.get("Permissions-Policy")).toContain("camera=()");
    });
  });
});
