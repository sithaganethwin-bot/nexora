import crypto from "crypto";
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

const ProviderCBalanceSchema = z.object({
  account: z.object({
    available_funds: z.coerce.number().finite(),
    iso_currency: z.string().length(3).default("USD"),
  }),
});

const ProviderCServicesSchema = z.object({
  catalog: z.array(
    z.object({
      sku: z.string().min(1),
      label: z.string().min(1),
      channel: z.string().optional(),
      price: z.coerce.number().nonnegative(),
      iso_currency: z.string().length(3).optional(),
      in_stock: z.boolean().optional(),
    })
  ),
});

function buildSignedHeaders(creds: ProviderCredentials, path: string): Record<string, string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const headers: Record<string, string> = {
    [creds.authHeaderName || "X-Client-Key"]: creds.apiKey,
    "X-Timestamp": timestamp,
  };
  if (creds.apiSecret) {
    const signature = crypto
      .createHmac("sha256", creds.apiSecret)
      .update(`${timestamp}:${path}`)
      .digest("hex");
    headers["X-Signature"] = signature;
  }
  return headers;
}

/**
 * Provider C Adapter — Signed Key + Secret HMAC API
 * Expected endpoints:
 *   GET {baseUrl}/account/funds
 *   GET {baseUrl}/offerings
 */
export const providerCAdapter: ProviderAdapter = {
  type: "provider_c",
  label: "Provider C (HMAC Key + Secret)",
  description: "API using key + optional HMAC-SHA256 request signing headers.",

  async testConnection(creds: ProviderCredentials): Promise<ConnectionTestResult> {
    if (isLocalMockEnabled() && creds.baseUrl.startsWith("mock://")) {
      return {
        ok: true,
        healthStatus: "healthy",
        latencyMs: 63,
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
        latencyMs: 60,
        message: "[MOCK ADAPTER] Simulated balance response for local dev only.",
        isMock: true,
      };
    }

    const started = Date.now();
    try {
      const base = normalizeBaseUrl(creds.baseUrl);
      const path = "/account/funds";
      const { data, latencyMs } = await safeProviderFetch({
        url: `${base}${path}`,
        headers: buildSignedHeaders(creds, path),
      });

      const parsed = ProviderCBalanceSchema.safeParse(data);
      if (!parsed.success) {
        return {
          ok: false,
          latencyMs,
          message: "Provider C funds payload did not match expected schema.",
        };
      }

      return {
        ok: true,
        balance: parsed.data.account.available_funds,
        currency: parsed.data.account.iso_currency.toUpperCase(),
        latencyMs,
        message: "Balance verified via Provider C API.",
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        message:
          err instanceof ProviderApiError
            ? err.message
            : "Unexpected error while syncing Provider C balance.",
      };
    }
  },

  async fetchServices(creds: ProviderCredentials): Promise<ServiceSyncResult> {
    if (isLocalMockEnabled() && creds.baseUrl.startsWith("mock://")) {
      return {
        ok: true,
        services: [],
        latencyMs: 65,
        message: "[MOCK ADAPTER] Mock service sync active (0 mock records).",
        isMock: true,
      };
    }

    const started = Date.now();
    try {
      const base = normalizeBaseUrl(creds.baseUrl);
      const path = "/offerings";
      const { data, latencyMs } = await safeProviderFetch({
        url: `${base}${path}`,
        headers: buildSignedHeaders(creds, path),
      });

      const parsed = ProviderCServicesSchema.safeParse(data);
      if (!parsed.success) {
        return {
          ok: false,
          services: [],
          latencyMs,
          message: "Provider C catalog payload failed Zod validation.",
        };
      }

      return {
        ok: true,
        latencyMs,
        message: `Synchronized ${parsed.data.catalog.length} services from Provider C.`,
        services: parsed.data.catalog.map((item) => ({
          externalId: item.sku,
          name: item.label,
          category: item.channel,
          quotedCost: item.price,
          currency: (item.iso_currency ?? "USD").toUpperCase(),
          availability: item.in_stock === false ? "unavailable" : "available",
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
            : "Unexpected error while syncing Provider C services.",
      };
    }
  },
};
