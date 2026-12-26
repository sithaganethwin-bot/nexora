import { z } from "zod";
import type { AdapterType, HealthStatus } from "@/types/database";

export interface ProviderCredentials {
  baseUrl: string;
  apiKey: string;
  apiSecret?: string | null;
  authHeaderName?: string;
}

export interface ConnectionTestResult {
  ok: boolean;
  healthStatus: HealthStatus;
  latencyMs: number;
  message: string;
  isMock?: boolean;
  httpStatus?: number;
}

export interface BalanceSyncResult {
  ok: boolean;
  balance?: number;
  currency?: string;
  latencyMs: number;
  message: string;
  isMock?: boolean;
}

export const ExternalServiceItemSchema = z.object({
  externalId: z.string().min(1),
  name: z.string().min(1),
  category: z.string().optional(),
  quotedCost: z.number().nonnegative(),
  currency: z.string().length(3).default("USD"),
  availability: z.enum(["available", "limited", "unavailable"]).default("available"),
  audienceScope: z.enum(["sri_lanka", "foreign", "both"]).default("both"),
});

export type ExternalServiceItem = z.infer<typeof ExternalServiceItemSchema>;

export interface ServiceSyncResult {
  ok: boolean;
  services: ExternalServiceItem[];
  latencyMs: number;
  message: string;
  isMock?: boolean;
}

export interface ProviderAdapter {
  readonly type: AdapterType;
  readonly label: string;
  readonly description: string;
  testConnection(creds: ProviderCredentials): Promise<ConnectionTestResult>;
  fetchBalance(creds: ProviderCredentials): Promise<BalanceSyncResult>;
  fetchServices(creds: ProviderCredentials): Promise<ServiceSyncResult>;
}
