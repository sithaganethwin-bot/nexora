import { z } from "zod";
import {
  isLocalMockEnabled,
  normalizeBaseUrl,
  ProviderApiError,
  safeProviderFetch,
} from "./http-client";
import type {
  BalanceSyncResult,
  ConnectionTestResult,
  ProviderAdapter,
  ProviderCredentials,
  ServiceSyncResult,
} from "./types";

const ProviderABalanceSchema = z.object({
  balance: z.coerce.number().finite(),
  currency: z.string().length(3).default("USD"),
});

const ProviderAServicesSchema = z.object({
  services: z.array(
    z.object({
      id: z.union([z.string(), z.number()]).transform(String),
      name: z.string().min(1),
      category: z.string().optional(),
      rate: z.coerce.number().nonnegative(),
      currency: z.string().length(3).optional(),
      status: z.enum(["available", "limited", "unavailable"]).optional(),
    })
  ),
});

/**
 * Provider A Adapter — Standard Bearer REST JSON API
 * Expected endpoints:
 *   GET {baseUrl}/v1/account/balance
 *   GET {baseUrl}/v1/services
 */
export const providerAAdapter: ProviderAdapter = {
  type: "provider_a",
  label: "Provider A (Bearer REST)",
  description: "Standard REST JSON API using Bearer token authorization.",

  async testConnection(creds: ProviderCredentials): Promise<ConnectionTestResult> {
    if (isLocalMockEnabled() && creds.baseUrl.startsWith("mock://")) {
      return {
        ok: true,
        healthStatus: "healthy",
        latencyMs: 42,
        message: "[MOCK ADAPTER] Local development test succeeded. No live API contacted.",
        isMock: true,
      };
    }

    const res = await this.fetchBalance(creds);
    return {
      ok: res.ok,
      healthStatus: res.ok ? "healthy" : "down",
      latencyMs: res.latencyMs,
      message: res.message,
      isMock: res.isMock,
    };
  },

  async fetchBalance(creds: ProviderCredentials): Promise<BalanceSyncResult> {
    if (isLocalMockEnabled() && creds.baseUrl.startsWith("mock://")) {
      return {
        ok: true,
        balance: 0,
        currency: "USD",
        latencyMs: 38,
        message: "[MOCK ADAPTER] Simulated balance response for local dev only.",
        isMock: true,
      };
    }

    const started = Date.now();
    try {
      const base = normalizeBaseUrl(creds.baseUrl);
      const headerName = creds.authHeaderName || "Authorization";
      const headerValue =
        headerName.toLowerCase() === "authorization"
          ? `Bearer ${creds.apiKey}`
          : creds.apiKey;

      const { data, latencyMs } = await safeProviderFetch({
        url: `${base}/v1/account/balance`,
        headers: { [headerName]: headerValue },
      });

      const parsed = ProviderABalanceSchema.safeParse(data);
      if (!parsed.success) {
        return {
          ok: false,
          latencyMs,
          message: "Provider A balance payload did not match expected schema.",
        };
      }

      return {
        ok: true,
        balance: parsed.data.balance,
        currency: parsed.data.currency.toUpperCase(),
        latencyMs,
        message: "Balance verified via Provider A API.",
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        message:
          err instanceof ProviderApiError
            ? err.message
            : "Unexpected error while syncing Provider A balance.",
      };
    }
  },

  async fetchServices(creds: ProviderCredentials): Promise<ServiceSyncResult> {
    if (isLocalMockEnabled() && creds.baseUrl.startsWith("mock://")) {
      return {
        ok: true,
        services: [],
        latencyMs: 45,
        message: "[MOCK ADAPTER] Mock service sync active (0 mock records).",
        isMock: true,
      };
    }

    const started = Date.now();
    try {
      const base = normalizeBaseUrl(creds.baseUrl);
      const headerName = creds.authHeaderName || "Authorization";
      const headerValue =
        headerName.toLowerCase() === "authorization"
          ? `Bearer ${creds.apiKey}`
          : creds.apiKey;

      const { data, latencyMs } = await safeProviderFetch({
        url: `${base}/v1/services`,
        headers: { [headerName]: headerValue },
      });

      const parsed = ProviderAServicesSchema.safeParse(data);
      if (!parsed.success) {
        return {
          ok: false,
          services: [],
          latencyMs,
          message: "Provider A services response failed Zod validation.",
        };
      }

      return {
        ok: true,
        latencyMs,
        message: `Synchronized ${parsed.data.services.length} services from Provider A.`,
        services: parsed.data.services.map((s) => ({
          externalId: s.id,
          name: s.name,
          category: s.category,
          quotedCost: s.rate,
          currency: (s.currency ?? "USD").toUpperCase(),
          availability: s.status ?? "available",
          audienceScope: "both",
        })),
      };
    } catch (err) {
      return {
        ok: false,
        services: [],
        latencyMs: Date.now() - started,
        message:
          err instanceof ProviderApiError
            ? err.message
            : "Unexpected error while syncing Provider A services.",
      };
    }
  },
};
