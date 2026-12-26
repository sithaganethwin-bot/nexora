import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetAuthenticatedOwner,
  mockRevalidatePath,
  mockLogActivity,
  mockDecryptSecret,
  mockGetProviderAdapter,
} = vi.hoisted(() => ({
  mockGetAuthenticatedOwner: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockLogActivity: vi.fn(),
  mockDecryptSecret: vi.fn(),
  mockGetProviderAdapter: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedOwner: mockGetAuthenticatedOwner,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock("@/actions/activity", () => ({
  logActivity: mockLogActivity,
}));

vi.mock("@/lib/crypto", () => ({
  createSecretHint: vi.fn(() => "****test"),
  decryptSecret: mockDecryptSecret,
  encryptSecret: vi.fn(() => "enc:test"),
  isEncryptionConfigured: vi.fn(() => true),
}));

vi.mock("@/lib/providers", () => ({
  getProviderAdapter: mockGetProviderAdapter,
}));

import {
  createProviderAction,
  deleteProviderAction,
  syncProviderBalanceAction,
  syncProviderServicesAction,
  updateProviderAction,
} from "@/actions/providers";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const PROVIDER_ID = "22222222-2222-4222-8222-222222222222";

const VALID_PROVIDER_INPUT = {
  name: "Provider A — Primary Ads",
  slug: "provider-a-ads",
  adapter_type: "provider_a" as const,
  api_base_url: "https://api.example.test",
  auth_header_name: "Authorization",
  currency: "usd",
  notes: "Authorized advertising account",
};

describe("Provider validation & balance/currency integrity (zero-DB)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("createProviderAction", () => {
    it("accepts a valid provider profile and initializes current_balance to 0", async () => {
      let capturedInsert: Record<string, unknown> | undefined;

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: {
          from: vi.fn(() => ({
            insert: vi.fn((payload: Record<string, unknown>) => {
              capturedInsert = payload;
              return {
                select: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: { id: PROVIDER_ID, name: VALID_PROVIDER_INPUT.name },
                    error: null,
                  }),
                })),
              };
            }),
          })),
        },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await createProviderAction({
        ...VALID_PROVIDER_INPUT,
        current_balance: 50000,
      } as unknown as Parameters<typeof createProviderAction>[0]);

      expect(res).toEqual({ ok: true, id: PROVIDER_ID });
      expect(capturedInsert?.current_balance).toBe(0);
      expect(capturedInsert?.currency).toBe("USD");
      expect(capturedInsert?.balance_source).toBe("manual");
    });

    it("rejects invalid currency before calling Supabase", async () => {
      const res = await createProviderAction({
        ...VALID_PROVIDER_INPUT,
        currency: "U$",
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/3-letter ISO/i);
      }
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("rejects invalid slug and short name before calling Supabase", async () => {
      const badName = await createProviderAction({
        ...VALID_PROVIDER_INPUT,
        name: "A",
      });
      expect(badName.ok).toBe(false);

      const badSlug = await createProviderAction({
        ...VALID_PROVIDER_INPUT,
        slug: "Invalid Slug!",
      });
      expect(badSlug.ok).toBe(false);
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });
  });

  describe("updateProviderAction", () => {
    it("rejects invalid providerId UUID before calling Supabase", async () => {
      const res = await updateProviderAction("bad-provider-id", VALID_PROVIDER_INPUT);
      expect(res).toEqual({ ok: false, error: "Invalid provider ID." });
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("never includes current_balance or balance_source in update payload even if smuggled", async () => {
      let capturedUpdate: Record<string, unknown> | undefined;

      const from = vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn().mockResolvedValue({
                data: { id: PROVIDER_ID, currency: "USD" },
                error: null,
              }),
            })),
          })),
        })),
        update: vi.fn((payload: Record<string, unknown>) => {
          capturedUpdate = payload;
          return {
            eq: vi.fn(() => ({
              eq: vi.fn().mockResolvedValue({ error: null }),
            })),
          };
        }),
      }));

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await updateProviderAction(PROVIDER_ID, {
        ...VALID_PROVIDER_INPUT,
        current_balance: 999999,
        balance_source: "api_verified",
      } as unknown as Parameters<typeof updateProviderAction>[1]);

      expect(res).toEqual({ ok: true });
      expect(capturedUpdate).toBeDefined();
      expect("current_balance" in (capturedUpdate ?? {})).toBe(false);
      expect("balance_source" in (capturedUpdate ?? {})).toBe(false);
    });

    it("handles SQLSTATE 22023 when database blocks currency change with linked transactions", async () => {
      const from = vi.fn((table: string) => {
        if (table === "transactions") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({ data: [], error: null }),
                })),
              })),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: { id: PROVIDER_ID, currency: "USD" },
                  error: null,
                }),
              })),
            })),
          })),
          update: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn().mockResolvedValue({
                error: { code: "22023", message: "currency trigger rejected" },
              }),
            })),
          })),
        };
      });

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await updateProviderAction(PROVIDER_ID, {
        ...VALID_PROVIDER_INPUT,
        currency: "LKR",
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/cannot change provider currency/i);
      }
      expect(mockLogActivity).not.toHaveBeenCalled();
    });
  });

  describe("syncProviderBalanceAction", () => {
    const CONFIGURED_PROVIDER_ROW = {
      id: PROVIDER_ID,
      name: "Provider A — Primary Ads",
      adapter_type: "provider_a",
      api_base_url: "https://api.example.test",
      encrypted_api_key: "enc:fake-key",
      encrypted_api_secret: null,
      auth_header_name: "Authorization",
      current_balance: 100,
      currency: "USD",
    };

    function setupSyncMocks(options: {
      adapterResult: {
        ok: boolean;
        balance?: number;
        currency?: string;
        message: string;
        latencyMs?: number;
        isMock: boolean;
      };
      providerUpdateResult?: { data: unknown; error: unknown };
      logInsertResult?: { error: unknown };
    }) {
      mockDecryptSecret.mockReturnValue("dec-fake-key-never-log");
      mockGetProviderAdapter.mockReturnValue({
        fetchBalance: vi.fn().mockResolvedValue(options.adapterResult),
      });

      const updateSpy = vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn().mockResolvedValue(
                options.providerUpdateResult ?? {
                  data: { id: PROVIDER_ID },
                  error: null,
                }
              ),
            })),
          })),
        })),
      }));

      const logInsertSpy = vi
        .fn()
        .mockResolvedValue(options.logInsertResult ?? { error: null });

      const from = vi.fn((table: string) => {
        if (table === "providers") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: CONFIGURED_PROVIDER_ROW,
                    error: null,
                  }),
                })),
              })),
            })),
            update: updateSpy,
          };
        }
        if (table === "provider_balance_logs") {
          return { insert: logInsertSpy };
        }
        throw new Error(`Unexpected table ${table}`);
      });

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      return { updateSpy, logInsertSpy };
    }

    it("blocks isMock: true responses without updating providers or balance logs", async () => {
      const { updateSpy, logInsertSpy } = setupSyncMocks({
        adapterResult: {
          ok: true,
          balance: 999,
          currency: "USD",
          message: "Mock balance",
          latencyMs: 12,
          isMock: true,
        },
      });

      const res = await syncProviderBalanceAction(PROVIDER_ID);

      expect(res.ok).toBe(false);
      expect(res.isMock).toBe(true);
      expect(updateSpy).not.toHaveBeenCalled();
      expect(logInsertSpy).not.toHaveBeenCalled();
      expect(mockLogActivity).toHaveBeenCalledWith(
        expect.anything(),
        OWNER_ID,
        expect.objectContaining({ action: "balance_sync_mock_blocked" })
      );
      expect(mockLogActivity).not.toHaveBeenCalledWith(
        expect.anything(),
        OWNER_ID,
        expect.objectContaining({ action: "balance_synced" })
      );
    });

    it("fails safely on SQLSTATE 22023 without logging balance_synced or inserting history", async () => {
      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      const { logInsertSpy } = setupSyncMocks({
        adapterResult: {
          ok: true,
          balance: 250.75,
          currency: "LKR",
          message: "Synced",
          latencyMs: 40,
          isMock: false,
        },
        providerUpdateResult: {
          data: null,
          error: { code: "22023", message: "currency conflict" },
        },
      });

      const res = await syncProviderBalanceAction(PROVIDER_ID);

      expect(res.ok).toBe(false);
      if (!res.ok && "error" in res) {
        expect(res.error).toMatch(/conflicts with existing financial transactions/i);
      }
      expect(logInsertSpy).not.toHaveBeenCalled();
      expect(mockLogActivity).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalled();
    });

    it("fails safely on SQLSTATE 40P01 without logging balance_synced or inserting history", async () => {
      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      const { logInsertSpy } = setupSyncMocks({
        adapterResult: {
          ok: true,
          balance: 250.75,
          currency: "USD",
          message: "Synced",
          latencyMs: 40,
          isMock: false,
        },
        providerUpdateResult: {
          data: null,
          error: { code: "40P01", message: "deadlock detected" },
        },
      });

      const res = await syncProviderBalanceAction(PROVIDER_ID);

      expect(res.ok).toBe(false);
      if (!res.ok && "error" in res) {
        expect(res.error).toMatch(/concurrent financial update/i);
      }
      expect(logInsertSpy).not.toHaveBeenCalled();
      expect(mockLogActivity).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalled();
    });

    it("reports partial failure accurately when provider UPDATE succeeds but history INSERT fails", async () => {
      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      setupSyncMocks({
        adapterResult: {
          ok: true,
          balance: 250.75,
          currency: "USD",
          message: "Synced",
          latencyMs: 40,
          isMock: false,
        },
        providerUpdateResult: {
          data: { id: PROVIDER_ID },
          error: null,
        },
        logInsertResult: {
          error: { code: "42501", message: "insert failed on history table" },
        },
      });

      const res = await syncProviderBalanceAction(PROVIDER_ID);

      expect(res).toEqual({
        ok: false,
        error:
          "Provider balance was updated, but its balance history log could not be saved.",
        balance: 250.75,
        currency: "USD",
        isMock: false,
      });
      expect(mockLogActivity).not.toHaveBeenCalled();
      expect(mockRevalidatePath).toHaveBeenCalledWith("/providers");
      expect(consoleErrorSpy).toHaveBeenCalled();
      const loggedPayload = JSON.stringify(consoleErrorSpy.mock.calls);
      expect(loggedPayload).not.toContain("dec-fake-key-never-log");
    });

    it("preserves normal success behavior when both UPDATE and history INSERT succeed", async () => {
      const { updateSpy, logInsertSpy } = setupSyncMocks({
        adapterResult: {
          ok: true,
          balance: 250.75,
          currency: "USD",
          message: "Balance synchronized",
          latencyMs: 35,
          isMock: false,
        },
      });

      const res = await syncProviderBalanceAction(PROVIDER_ID);

      expect(res).toEqual({
        ok: true,
        message: "Balance synchronized",
        balance: 250.75,
        currency: "USD",
        isMock: false,
      });
      expect(updateSpy).toHaveBeenCalledTimes(1);
      expect(logInsertSpy).toHaveBeenCalledTimes(1);
      expect(mockLogActivity).toHaveBeenCalledWith(
        expect.anything(),
        OWNER_ID,
        expect.objectContaining({
          action: "balance_synced",
          severity: "success",
        })
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith("/providers");
    });
  });

  describe("syncProviderServicesAction", () => {
    it("rejects invalid providerId UUID before calling Supabase", async () => {
      const res = await syncProviderServicesAction("not-a-uuid");
      expect(res).toEqual({ ok: false, error: "Invalid provider ID." });
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("blocks mock service sync responses without writing to services or provider_services", async () => {
      mockDecryptSecret.mockReturnValue("dec-fake-key");
      mockGetProviderAdapter.mockReturnValue({
        fetchServices: vi.fn().mockResolvedValue({
          ok: true,
          services: [],
          latencyMs: 15,
          message: "Mock services",
          isMock: true,
        }),
      });

      const from = vi.fn((table: string) => {
        if (table === "providers") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: PROVIDER_ID,
                      name: "Provider A",
                      adapter_type: "provider_a",
                      api_base_url: "mock://local",
                      encrypted_api_key: "enc:k",
                      encrypted_api_secret: null,
                      auth_header_name: "Authorization",
                      currency: "USD",
                    },
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        throw new Error(`Should not write to table ${table} for mock sync`);
      });

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await syncProviderServicesAction(PROVIDER_ID);

      expect(res.ok).toBe(false);
      expect(res.isMock).toBe(true);
      expect(mockLogActivity).toHaveBeenCalledWith(
        expect.anything(),
        OWNER_ID,
        expect.objectContaining({ action: "service_sync_mock_blocked" })
      );
    });

    it("upserts approved provider service mappings when real adapter returns services", async () => {
      mockDecryptSecret.mockReturnValue("dec-real-key");
      mockGetProviderAdapter.mockReturnValue({
        fetchServices: vi.fn().mockResolvedValue({
          ok: true,
          latencyMs: 62,
          message: "Synced 1 service",
          isMock: false,
          services: [
            {
              externalId: "ext-101",
              name: "Search Campaign Placement",
              category: "paid_search",
              quotedCost: 12.5,
              currency: "USD",
              availability: "available",
              audienceScope: "both",
            },
          ],
        }),
      });

      const upsertSpy = vi.fn().mockResolvedValue({ error: null });
      const from = vi.fn((table: string) => {
        if (table === "providers") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: PROVIDER_ID,
                      name: "Provider A",
                      adapter_type: "provider_a",
                      api_base_url: "https://api.example.test",
                      encrypted_api_key: "enc:k",
                      encrypted_api_secret: null,
                      auth_header_name: "Authorization",
                      currency: "USD",
                    },
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        if (table === "services") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn().mockResolvedValue({
                data: [{ id: "svc-1", name: "Search Campaign Placement" }],
                error: null,
              }),
            })),
          };
        }
        if (table === "provider_services") {
          return { upsert: upsertSpy };
        }
        throw new Error(`Unexpected table ${table}`);
      });

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await syncProviderServicesAction(PROVIDER_ID);

      expect(res).toEqual({
        ok: true,
        syncedCount: 1,
        message: "Synchronized 1 service mapping(s) from Provider A.",
        isMock: false,
      });
      expect(upsertSpy).toHaveBeenCalledTimes(1);
      expect(mockLogActivity).toHaveBeenCalledWith(
        expect.anything(),
        OWNER_ID,
        expect.objectContaining({ action: "services_synced", severity: "success" })
      );
    });
  });

  describe("deleteProviderAction", () => {
    it("rejects invalid providerId UUID before calling Supabase", async () => {
      const res = await deleteProviderAction("invalid-id");
      expect(res).toEqual({ ok: false, error: "Invalid provider ID." });
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("blocks deletion when linked transactions exist without calling delete or logActivity", async () => {
      const deleteSpy = vi.fn();

      const from = vi.fn((table: string) => {
        if (table === "transactions") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({
                    data: [{ id: "tx-1" }],
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        return { delete: deleteSpy };
      });

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await deleteProviderAction(PROVIDER_ID);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/linked financial transactions exist/i);
      }
      expect(deleteSpy).not.toHaveBeenCalled();
      expect(mockLogActivity).not.toHaveBeenCalled();
    });

    it("blocks deletion when linked campaigns exist without calling delete or logActivity", async () => {
      const deleteSpy = vi.fn();

      const from = vi.fn((table: string) => {
        if (table === "transactions") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({ data: [], error: null }),
                })),
              })),
            })),
          };
        }
        if (table === "campaigns") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({
                    data: [{ id: "camp-1" }],
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        return { delete: deleteSpy };
      });

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await deleteProviderAction(PROVIDER_ID);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/linked campaigns exist/i);
      }
      expect(deleteSpy).not.toHaveBeenCalled();
      expect(mockLogActivity).not.toHaveBeenCalled();
    });

    it("handles SQLSTATE 23503 on delete without creating an activity log", async () => {
      const from = vi.fn((table: string) => {
        if (table === "transactions" || table === "campaigns") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({ data: [], error: null }),
                })),
              })),
            })),
          };
        }
        return {
          delete: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: null,
                    error: { code: "23503", message: "violates foreign key" },
                  }),
                })),
              })),
            })),
          })),
        };
      });

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await deleteProviderAction(PROVIDER_ID);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/linked campaigns or financial transactions exist/i);
      }
      expect(mockLogActivity).not.toHaveBeenCalled();
    });

    it("deletes provider cleanly when no linked transactions or campaigns exist", async () => {
      const from = vi.fn((table: string) => {
        if (table === "transactions" || table === "campaigns") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({ data: [], error: null }),
                })),
              })),
            })),
          };
        }
        return {
          delete: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: { id: PROVIDER_ID, name: "Provider A — Primary Ads" },
                    error: null,
                  }),
                })),
              })),
            })),
          })),
        };
      });

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await deleteProviderAction(PROVIDER_ID);

      expect(res).toEqual({ ok: true });
      expect(mockLogActivity).toHaveBeenCalledWith(
        expect.anything(),
        OWNER_ID,
        expect.objectContaining({ action: "provider_deleted" })
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith("/providers");
    });
  });
});
