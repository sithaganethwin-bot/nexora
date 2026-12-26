import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetAuthenticatedOwner, mockRevalidatePath, mockLogActivity } =
  vi.hoisted(() => ({
    mockGetAuthenticatedOwner: vi.fn(),
    mockRevalidatePath: vi.fn(),
    mockLogActivity: vi.fn(),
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

import {
  createCampaignAction,
  deleteCampaignAction,
  updateCampaignAction,
  updateCampaignStatusAction,
} from "@/actions/campaigns";
import type { CampaignStatus } from "@/types/database";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const CAMPAIGN_ID = "33333333-3333-4333-8333-333333333333";

const VALID_CAMPAIGN_INPUT = {
  name: "Q2 Brand Launch",
  audience_id: null,
  audience_mode: "sri_lanka" as const,
  target_country: "LK",
  service_id: null,
  service_category: "social_ads",
  preferred_provider_id: null,
  budget: 1500,
  currency: "LKR",
  start_date: "2026-04-01",
  end_date: "2026-04-30",
  status: "draft" as const,
  notes: "Colombo metro focus",
};

describe("Campaign validation & financial integrity (zero-DB)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("createCampaignAction", () => {
    it("creates a valid campaign and forces spent_amount to 0 even if client smuggles spent_amount", async () => {
      let capturedInsertPayload: Record<string, unknown> | undefined;
      const single = vi.fn().mockResolvedValue({
        data: { id: CAMPAIGN_ID, name: "Q2 Brand Launch" },
        error: null,
      });
      const select = vi.fn(() => ({ single }));
      const insert = vi.fn((payload: Record<string, unknown>) => {
        capturedInsertPayload = payload;
        return { select };
      });

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from: vi.fn(() => ({ insert })) },
        user: { id: OWNER_ID },
        configured: true,
      });

      // Attempt to smuggle client-controlled spent_amount
      const res = await createCampaignAction({
        ...VALID_CAMPAIGN_INPUT,
        spent_amount: 9999,
      } as unknown as Parameters<typeof createCampaignAction>[0]);

      expect(res).toEqual({ ok: true, id: CAMPAIGN_ID });
      expect(capturedInsertPayload).toBeDefined();
      expect(capturedInsertPayload?.spent_amount).toBe(0);
      expect(capturedInsertPayload?.currency).toBe("LKR");
      expect(capturedInsertPayload?.owner_id).toBe(OWNER_ID);
    });

    it("rejects negative budget before calling Supabase", async () => {
      const res = await createCampaignAction({
        ...VALID_CAMPAIGN_INPUT,
        budget: -100,
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/0 or greater/i);
      }
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("rejects invalid currency length before calling Supabase", async () => {
      const res = await createCampaignAction({
        ...VALID_CAMPAIGN_INPUT,
        currency: "USDD",
      });

      expect(res.ok).toBe(false);
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("rejects Sri Lanka audience targeting a non-LK country", async () => {
      const res = await createCampaignAction({
        ...VALID_CAMPAIGN_INPUT,
        audience_mode: "sri_lanka",
        target_country: "US",
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/LK/);
      }
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("rejects Foreign audience targeting LK", async () => {
      const res = await createCampaignAction({
        ...VALID_CAMPAIGN_INPUT,
        audience_mode: "foreign",
        target_country: "LK",
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/cannot target LK/i);
      }
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });
  });

  describe("updateCampaignAction", () => {
    it("rejects invalid campaignId UUID before calling Supabase", async () => {
      const res = await updateCampaignAction("not-a-uuid", VALID_CAMPAIGN_INPUT);

      expect(res).toEqual({ ok: false, error: "Invalid campaign ID." });
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("never includes spent_amount in the update payload even if smuggled in input", async () => {
      let capturedUpdatePayload: Record<string, unknown> | undefined;

      const from = vi.fn((table: string) => {
        if (table === "campaigns") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: { id: CAMPAIGN_ID, currency: "LKR" },
                    error: null,
                  }),
                })),
              })),
            })),
            update: vi.fn((payload: Record<string, unknown>) => {
              capturedUpdatePayload = payload;
              return {
                eq: vi.fn(() => ({
                  eq: vi.fn().mockResolvedValue({ error: null }),
                })),
              };
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      });

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await updateCampaignAction(CAMPAIGN_ID, {
        ...VALID_CAMPAIGN_INPUT,
        spent_amount: 12345,
      } as unknown as Parameters<typeof updateCampaignAction>[1]);

      expect(res).toEqual({ ok: true });
      expect(capturedUpdatePayload).toBeDefined();
      expect("spent_amount" in (capturedUpdatePayload ?? {})).toBe(false);
    });

    it("blocks currency change when linked transactions exist", async () => {
      const updateSpy = vi.fn();

      const from = vi.fn((table: string) => {
        if (table === "campaigns") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: { id: CAMPAIGN_ID, currency: "LKR" },
                    error: null,
                  }),
                })),
              })),
            })),
            update: updateSpy,
          };
        }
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
        throw new Error(`Unexpected table ${table}`);
      });

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await updateCampaignAction(CAMPAIGN_ID, {
        ...VALID_CAMPAIGN_INPUT,
        currency: "USD",
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/cannot change campaign currency/i);
      }
      expect(updateSpy).not.toHaveBeenCalled();
    });

    it("maps SQLSTATE 22023 and 40P01 from campaign update to safe user messages", async () => {
      for (const [code, expectedPattern] of [
        ["22023", /cannot change campaign currency/i],
        ["40P01", /concurrent financial update/i],
      ] as const) {
        const from = vi.fn(() => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: { id: CAMPAIGN_ID, currency: "LKR" },
                  error: null,
                }),
              })),
            })),
          })),
          update: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn().mockResolvedValue({
                error: { code, message: "raw postgres detail" },
              }),
            })),
          })),
        }));

        mockGetAuthenticatedOwner.mockResolvedValue({
          supabase: { from },
          user: { id: OWNER_ID },
          configured: true,
        });

        const res = await updateCampaignAction(CAMPAIGN_ID, VALID_CAMPAIGN_INPUT);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error).toMatch(expectedPattern);
          expect(res.error).not.toContain("raw postgres detail");
        }
      }
    });
  });

  describe("updateCampaignStatusAction", () => {
    it("updates status for a valid transition and logs activity", async () => {
      const from = vi.fn(() => ({
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              select: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: { id: CAMPAIGN_ID, name: "Q2 Brand Launch" },
                  error: null,
                }),
              })),
            })),
          })),
        })),
      }));

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await updateCampaignStatusAction(CAMPAIGN_ID, "paused");

      expect(res).toEqual({ ok: true });
      expect(mockLogActivity).toHaveBeenCalledWith(
        expect.anything(),
        OWNER_ID,
        expect.objectContaining({
          action: "campaign_status_changed",
          severity: "info",
        })
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith(`/campaigns/${CAMPAIGN_ID}`);
    });

    it("rejects an invalid status before calling Supabase or logging activity", async () => {
      const res = await updateCampaignStatusAction(
        CAMPAIGN_ID,
        "archived" as unknown as CampaignStatus
      );

      expect(res.ok).toBe(false);
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
      expect(mockLogActivity).not.toHaveBeenCalled();
    });

    it("returns a safe error on database failure and never creates a success activity log", async () => {
      const from = vi.fn(() => ({
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              select: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: null,
                  error: { code: "40P01", message: "deadlock detected" },
                }),
              })),
            })),
          })),
        })),
      }));

      mockGetAuthenticatedOwner.mockResolvedValue({
        supabase: { from },
        user: { id: OWNER_ID },
        configured: true,
      });

      const res = await updateCampaignStatusAction(CAMPAIGN_ID, "cancelled");

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/concurrent financial update/i);
        expect(res.error).not.toContain("deadlock detected");
      }
      expect(mockLogActivity).not.toHaveBeenCalled();
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });
  });

  describe("deleteCampaignAction", () => {
    it("rejects invalid campaignId UUID before calling Supabase", async () => {
      const res = await deleteCampaignAction("bad-uuid");
      expect(res).toEqual({ ok: false, error: "Invalid campaign ID." });
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("maps SQLSTATE 23503 (ON DELETE RESTRICT) to a safe financial-history message", async () => {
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
          delete: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: null,
                    error: {
                      code: "23503",
                      message:
                        'update or delete on table "campaigns" violates foreign key constraint',
                    },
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

      const res = await deleteCampaignAction(CAMPAIGN_ID);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/linked financial transactions exist/i);
        expect(res.error).not.toContain("foreign key constraint");
      }
      expect(mockLogActivity).not.toHaveBeenCalled();
    });
  });
});
