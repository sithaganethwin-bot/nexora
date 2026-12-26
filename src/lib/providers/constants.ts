import type { AdapterType } from "@/types/database";

/**
 * Client-safe adapter metadata.
 * Kept separate from src/lib/providers/index.ts so Client Components never
 * bundle server-only provider adapters or Node's crypto module.
 */
export const ADAPTER_OPTIONS: {
  value: AdapterType;
  label: string;
  description: string;
}[] = [
  {
    value: "provider_a",
    label: "Provider A (Bearer REST)",
    description: "Standard REST JSON API using Bearer token authorization.",
  },
  {
    value: "provider_b",
    label: "Provider B (X-API-Key Envelope)",
    description:
      "JSON API using X-API-Key header and nested data envelope responses.",
  },
  {
    value: "provider_c",
    label: "Provider C (HMAC Key + Secret)",
    description:
      "API using key + optional HMAC-SHA256 request signing headers.",
  },
  {
    value: "custom_http",
    label: "Custom REST HTTP",
    description: "Generic Bearer/Header REST adapter for additional providers.",
  },
];
