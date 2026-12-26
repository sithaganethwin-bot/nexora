import type { AdapterType } from "@/types/database";
import { providerAAdapter } from "./provider-a";
import { providerBAdapter } from "./provider-b";
import { providerCAdapter } from "./provider-c";
import type { ProviderAdapter } from "./types";

const ADAPTER_REGISTRY: Record<AdapterType, ProviderAdapter> = {
  provider_a: providerAAdapter,
  provider_b: providerBAdapter,
  provider_c: providerCAdapter,
  custom_http: providerAAdapter,
};

export function getProviderAdapter(type: AdapterType): ProviderAdapter {
  return ADAPTER_REGISTRY[type] ?? providerAAdapter;
}

export { ADAPTER_OPTIONS } from "./constants";
export * from "./types";
