import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetAuthenticatedOwner, mockRevalidatePath } = vi.hoisted(() => ({
  mockGetAuthenticatedOwner: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedOwner: mockGetAuthenticatedOwner,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

import {
  deleteTransactionAction,
  recordTransactionAction,
} from "@/actions/transactions";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const PROVIDER_ID = "22222222-2222-4222-8222-222222222222";
const CAMPAIGN_ID = "33333333-3333-4333-8333-333333333333";
const TX_ID = "44444444-4444-4444-8444-444444444444";

function createRpcMock(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(result);
  mockGetAuthenticatedOwner.mockResolvedValue({
    supabase: { rpc },
    user: { id: OWNER_ID },
    configured: true,
  });
  return rpc;
}

describe("Transaction validation & RPC error handling (zero-DB)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("recordTransactionAction — input validation", () => {
    it("accepts a valid positive amount and normalizes currency & reference_code", async () => {
      const rpc = createRpcMock({
        data: [
          {
            transaction_id: TX_ID,
            applied_to_provider_balance: true,
            applied_to_campaign_spend: true,
          },
        ],
        error: null,
      });

      const res = await recordTransactionAction({
        type: "campaign_expense",
        provider_id: PROVIDER_ID,
        campaign_id: CAMPAIGN_ID,
        amount: 125.5,
        currency: " usd ",
        reference_code: "  INV-100  ",
        description: "Search ad spend",
        occurred_at: "2026-01-15T10:00:00.000Z",
        update_provider_balance: true,
      });

      expect(res).toEqual({
        ok: true,
        id: TX_ID,
        appliedToProviderBalance: true,
        appliedToCampaignSpend: true,
      });
      expect(rpc).toHaveBeenCalledWith("record_manual_transaction", {
        p_type: "campaign_expense",
        p_amount: 125.5,
        p_currency: "USD",
        p_provider_id: PROVIDER_ID,
        p_campaign_id: CAMPAIGN_ID,
        p_reference_code: "INV-100",
        p_description: "Search ad spend",
        p_occurred_at: "2026-01-15T10:00:00.000Z",
        p_update_provider_balance: true,
      });
    });

    it("rejects zero amount before calling Supabase", async () => {
      const res = await recordTransactionAction({
        type: "top_up",
        provider_id: PROVIDER_ID,
        amount: 0,
        currency: "USD",
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/greater than 0/i);
      }
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("rejects negative amount before calling Supabase", async () => {
      const res = await recordTransactionAction({
        type: "top_up",
        provider_id: PROVIDER_ID,
        amount: -45.25,
        currency: "USD",
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/greater than 0/i);
      }
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("rejects invalid provider_id UUID before calling Supabase", async () => {
      const res = await recordTransactionAction({
        type: "top_up",
        provider_id: "not-a-uuid",
        amount: 100,
        currency: "USD",
      });

      expect(res.ok).toBe(false);
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("rejects invalid campaign_id UUID before calling Supabase", async () => {
      const res = await recordTransactionAction({
        type: "campaign_expense",
        campaign_id: "bad-campaign-id",
        amount: 50,
        currency: "USD",
      });

      expect(res.ok).toBe(false);
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("rejects invalid currency codes (non-3-letter)", async () => {
      const res = await recordTransactionAction({
        type: "top_up",
        provider_id: PROVIDER_ID,
        amount: 50,
        currency: "US",
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/3-letter ISO/i);
      }
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("allows nullable provider_id and campaign_id for standalone adjustments", async () => {
      const rpc = createRpcMock({
        data: [
          {
            transaction_id: TX_ID,
            applied_to_provider_balance: false,
            applied_to_campaign_spend: false,
          },
        ],
        error: null,
      });

      const res = await recordTransactionAction({
        type: "adjustment",
        provider_id: null,
        campaign_id: null,
        amount: 10,
        currency: "LKR",
      });

      expect(res.ok).toBe(true);
      expect(rpc).toHaveBeenCalledWith(
        "record_manual_transaction",
        expect.objectContaining({
          p_provider_id: null,
          p_campaign_id: null,
          p_currency: "LKR",
        })
      );
    });
  });

  describe("recordTransactionAction — PostgreSQL SQLSTATE error handling", () => {
    it("maps SQLSTATE 40P01 deadlock to a friendly retry message without leaking raw error", async () => {
      createRpcMock({
        data: null,
        error: {
          code: "40P01",
          message: "deadlock detected: Process 123 waits for ShareLock on transaction 456",
        },
      });

      const res = await recordTransactionAction({
        type: "top_up",
        provider_id: PROVIDER_ID,
        amount: 100,
        currency: "USD",
      });

      expect(res).toEqual({
        ok: false,
        error: "Another operation was processing at the same time. Please try again.",
      });
    });

    it("maps SQLSTATE 23505 duplicate reference code to a clear message", async () => {
      createRpcMock({
        data: null,
        error: { code: "23505", message: "duplicate key value violates unique constraint" },
      });

      const res = await recordTransactionAction({
        type: "top_up",
        provider_id: PROVIDER_ID,
        amount: 100,
        currency: "USD",
        reference_code: "INV-DUP",
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toContain("INV-DUP");
        expect(res.error).toMatch(/duplicate/i);
      }
    });

    it("maps SQLSTATE 42501 permission error to unauthorized message", async () => {
      createRpcMock({
        data: null,
        error: { code: "42501", message: "Unauthorized workspace owner" },
      });

      const res = await recordTransactionAction({
        type: "top_up",
        provider_id: PROVIDER_ID,
        amount: 100,
        currency: "USD",
      });

      expect(res).toEqual({
        ok: false,
        error: "Unauthorized: only the private workspace owner can record transactions.",
      });
    });

    it("propagates SQLSTATE 22023 (e.g. >2 decimals or currency mismatch) as { ok: false }", async () => {
      createRpcMock({
        data: null,
        error: {
          code: "22023",
          message: "Transaction amount cannot exceed 2 decimal places",
        },
      });

      const res = await recordTransactionAction({
        type: "top_up",
        provider_id: PROVIDER_ID,
        amount: 10.125,
        currency: "USD",
      });

      expect(res).toEqual({
        ok: false,
        error: "Transaction amount cannot exceed 2 decimal places",
      });
    });
  });

  describe("deleteTransactionAction — validation & SQLSTATE error handling", () => {
    it("rejects invalid transactionId UUID before calling Supabase", async () => {
      const res = await deleteTransactionAction("invalid-uuid");

      expect(res).toEqual({ ok: false, error: "Invalid transaction ID." });
      expect(mockGetAuthenticatedOwner).not.toHaveBeenCalled();
    });

    it("maps SQLSTATE 40P01 deadlock to friendly retry message", async () => {
      createRpcMock({
        data: null,
        error: { code: "40P01", message: "deadlock detected on relation campaigns" },
      });

      const res = await deleteTransactionAction(TX_ID);

      expect(res).toEqual({
        ok: false,
        error: "Another operation was processing at the same time. Please try again.",
      });
    });

    it("handles SQLSTATE 22023 reversal integrity failure without reporting success", async () => {
      createRpcMock({
        data: null,
        error: {
          code: "22023",
          message:
            "Cannot delete transaction: provider balance was synchronized via external API after this transaction was recorded.",
        },
      });

      const res = await deleteTransactionAction(TX_ID);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/synchronized via external API/i);
      }
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });

    it("handles SQLSTATE 42501 (non-manual deletion or unauthorized)", async () => {
      createRpcMock({
        data: null,
        error: { code: "42501", message: "Cannot delete non-manual transaction" },
      });

      const res = await deleteTransactionAction(TX_ID);

      expect(res).toEqual({
        ok: false,
        error: "Unauthorized: only the private workspace owner can delete transactions.",
      });
    });

    it("returns reversal flags when RPC succeeds", async () => {
      createRpcMock({
        data: [
          {
            deleted_id: TX_ID,
            reversed_provider_balance: true,
            reversed_campaign_spend: true,
          },
        ],
        error: null,
      });

      const res = await deleteTransactionAction(TX_ID);

      expect(res).toEqual({
        ok: true,
        reversedProviderBalance: true,
        reversedCampaignSpend: true,
      });
    });
  });
});
