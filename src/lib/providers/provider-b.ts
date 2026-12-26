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

const ProviderBBalanceSchema = z.object({
  status: z.string(),
  data: z.object({
    credit: z.coerce.number().finite(),
    currency_code: z.string().length(3).default("USD"),
  }),
});

const ProviderBServicesSchema = z.object({
  status: z.string(),
  items: z.array(
    z.object({
      service_code: z.union([z.string(), z.number()]).transform(String),
      title: z.string().min(1),
      group: z.string().optional(),
      unit_price: z.coerce.number().nonnegative(),
      currency_code: z.string().length(3).optional(),
      active: z.boolean().optional(),
    })
  ),
});

/**
 * Provider B Adapter — Custom X-API-Key Header & Wrapped Data Envelope
 * Expected endpoints:
 *   GET {baseUrl}/api/wallet
 *   GET {baseUrl}/api/catalog
 */
export const providerBAdapter: ProviderAdapter = {
  type: "provider_b",
  label: "Provider B (X-API-Key Envelope)",
  description: "JSON API using X-API-Key header and nested data envelope responses.",

  async testConnection(creds: ProviderCredentials): Promise<ConnectionTestResult> {
    if (isLocalMockEnabled() && creds.baseUrl.startsWith("mock://")) {
      return {
        ok: true,
        healthStatus: "healthy",
        latencyMs: 51,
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
        latencyMs: 49,
        message: "[MOCK ADAPTER] Simulated balance response for local dev only.",
        isMock: true,
      };
    }

    const started = Date.now();
    try {
      const base = normalizeBaseUrl(creds.baseUrl);
      const headerName = creds.authHeaderName || "X-API-Key";

      const { data, latencyMs } = await safeProviderFetch({
        url: `${base}/api/wallet`,
        headers: { [headerName]: creds.apiKey },
      });

      const parsed = ProviderBBalanceSchema.safeParse(data);
      if (!parsed.success) {
        return {
          ok: false,
          latencyMs,
          message: "Provider B wallet payload did not match expected schema.",
        };
      }

      return {
        ok: true,
        balance: parsed.data.data.credit,
        currency: parsed.data.data.currency_code.toUpperCase(),
        latencyMs,
        message: "Balance verified via Provider B API.",
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        message:
          err instanceof ProviderApiError
            ? err.message
            : "Unexpected error while syncing Provider B balance.",
      };
    }
  },

  async fetchServices(creds: ProviderCredentials): Promise<ServiceSyncResult> {
    if (isLocalMockEnabled() && creds.baseUrl.startsWith("mock://")) {
      return {
        ok: true,
        services: [],
        latencyMs: 53,
        message: "[MOCK ADAPTER] Mock service sync active (0 mock records).",
        isMock: true,
      };
    }

    const started = Date.now();
    try {
      const base = normalizeBaseUrl(creds.baseUrl);
      const headerName = creds.authHeaderName || "X-API-Key";

      const { data, latencyMs } = await safeProviderFetch({
        url: `${base}/api/catalog`,
        headers: { [headerName]: creds.apiKey },
      });

      const parsed = ProviderBServicesSchema.safeParse(data);
      if (!parsed.success) {
        return {
          ok: false,
          services: [],
          latencyMs,
          message: "Provider B catalog payload failed Zod validation.",
        };
      }

      return {
        ok: true,
        latencyMs,
        message: `Synchronized ${parsed.data.items.length} services from Provider B.`,
        services: parsed.data.items.map((item) => ({
          externalId: item.service_code,
          name: item.title,
          category: item.group,
          quotedCost: item.unit_price,
          currency: (item.currency_code ?? "USD").toUpperCase(),
          availability: item.active === false ? "unavailable" : "available",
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
            : "Unexpected error while syncing Provider B services.",
      };
    }
  },
};
