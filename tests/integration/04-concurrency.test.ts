import crypto from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createAuthenticatedTestClient,
  loadValidatedTestConfig,
} from "./helpers/client";

/**
 * Stage 2 — Concurrency & Race-Condition Verification
 * Note: Automatic database cleanup is intentionally omitted pending review.
 */
describe("Stage 2.4 — Concurrent Transaction Handling", () => {
  let clientA: SupabaseClient;
  let clientB: SupabaseClient;
  let ownerUserId: string;
  let providerId: string;
  let campaignId: string;
  const runTag = crypto.randomBytes(4).toString("hex");

  beforeAll(async () => {
    const config = loadValidatedTestConfig();
    const sessionA = await createAuthenticatedTestClient(config, "owner");
    const sessionB = await createAuthenticatedTestClient(config, "owner");
    clientA = sessionA.client;
    clientB = sessionB.client;
    ownerUserId = sessionA.userId;

    const { data: provider, error: provErr } = await clientA
      .from("providers")
      .insert({
        owner_id: ownerUserId,
        name: `Stage2 Conc Provider ${runTag}`,
        slug: `stage2-conc-prov-${runTag}`,
        adapter_type: "provider_c",
        auth_header_name: "X-Client-Key",
        currency: "USD",
        current_balance: 0,
        balance_source: "manual",
        connection_status: "unconfigured",
        health_status: "unknown",
      })
      .select("id")
      .single();
    if (provErr || !provider) {
      throw new Error(`Failed to create concurrency provider: ${provErr?.message}`);
    }
    providerId = provider.id;

    const { data: campaign, error: campErr } = await clientA
      .from("campaigns")
      .insert({
        owner_id: ownerUserId,
        name: `Stage2 Conc Campaign ${runTag}`,
        audience_mode: "foreign",
        target_country: "GB",
        service_category: "display_programmatic",
        preferred_provider_id: providerId,
        budget: 500,
        spent_amount: 0,
        currency: "USD",
        status: "draft",
      })
      .select("id")
      .single();
    if (campErr || !campaign) {
      throw new Error(`Failed to create concurrency campaign: ${campErr?.message}`);
    }
    campaignId = campaign.id;
  });

  it("allows exactly one winner on simultaneous duplicate reference_code inserts", async () => {
    const sharedRef = `CONC-DUP-${runTag}`;
    const args = {
      p_type: "top_up",
      p_amount: 100,
      p_currency: "USD",
      p_provider_id: providerId,
      p_campaign_id: null,
      p_reference_code: sharedRef,
      p_description: "Concurrent duplicate test",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: true,
    };

    const [resA, resB] = await Promise.all([
      clientA.rpc("record_manual_transaction", args),
      clientB.rpc("record_manual_transaction", args),
    ]);

    const successes = [resA, resB].filter((r) => !r.error);
    const failures = [resA, resB].filter((r) => Boolean(r.error));

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(failures[0]?.error?.code).toBe("23505");

    // Balance must be incremented exactly once (+100, not +200)
    const { data: prov } = await clientA
      .from("providers")
      .select("current_balance")
      .eq("id", providerId)
      .single();
    expect(Number(prov?.current_balance)).toBe(100);
  });

  it("allows exactly one winner on simultaneous double-delete without double-reversing balance", async () => {
    const rec = await clientA.rpc("record_manual_transaction", {
      p_type: "top_up",
      p_amount: 40,
      p_currency: "USD",
      p_provider_id: providerId,
      p_campaign_id: null,
      p_reference_code: `CONC-DEL-${runTag}`,
      p_description: "Double-delete target",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: true,
    });
    expect(rec.error).toBeNull();
    const txId = (Array.isArray(rec.data) ? rec.data[0] : rec.data).transaction_id;

    // Balance is now 140; simultaneous delete must reverse exactly once back to 100
    const [delA, delB] = await Promise.all([
      clientA.rpc("delete_manual_transaction", { p_transaction_id: txId }),
      clientB.rpc("delete_manual_transaction", { p_transaction_id: txId }),
    ]);

    const successes = [delA, delB].filter((r) => !r.error);
    const failures = [delA, delB].filter((r) => Boolean(r.error));

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(failures[0]?.error?.code).toBe("P0002");

    const { data: prov } = await clientA
      .from("providers")
      .select("current_balance")
      .eq("id", providerId)
      .single();
    expect(Number(prov?.current_balance)).toBe(100);
  });

  it("serializes concurrent campaign currency change vs. transaction insert and preserves post-race consistency", async () => {
    // Note: Over hosted Supabase Cloud WAN timing, a single Promise.all pair cannot
    // guarantee deterministic in-Postgres lock collision on every run, but it still
    // verifies that serialization invariants and post-race DB consistency hold.
    const [currencyUpdate, txInsert] = await Promise.all([
      clientA
        .from("campaigns")
        .update({ currency: "LKR" })
        .eq("id", campaignId),
      clientB.rpc("record_manual_transaction", {
        p_type: "campaign_expense",
        p_amount: 15,
        p_currency: "USD",
        p_provider_id: null,
        p_campaign_id: campaignId,
        p_reference_code: `CONC-CURR-${runTag}`,
        p_description: "Currency race test",
        p_occurred_at: new Date().toISOString(),
        p_update_provider_balance: false,
      }),
    ]);

    // Exactly one must succeed and the other must fail with 22023
    const okCount = [!currencyUpdate.error, !txInsert.error].filter(Boolean).length;
    expect(okCount).toBe(1);

    const failedError = currencyUpdate.error ?? txInsert.error;
    expect(failedError?.code).toBe("22023");

    // Verify post-race database consistency: committed campaign currency and
    // committed transactions for this campaign must never disagree.
    const { data: finalCampaign, error: campFetchErr } = await clientA
      .from("campaigns")
      .select("currency, spent_amount")
      .eq("id", campaignId)
      .single();
    expect(campFetchErr).toBeNull();

    const { data: finalTxs, error: txFetchErr } = await clientA
      .from("transactions")
      .select("id, currency, amount")
      .eq("campaign_id", campaignId);
    expect(txFetchErr).toBeNull();

    if (!currencyUpdate.error) {
      // Currency change won -> campaign is LKR and zero USD transactions exist
      expect(finalCampaign?.currency).toBe("LKR");
      expect(Number(finalCampaign?.spent_amount)).toBe(0);
      expect(finalTxs ?? []).toHaveLength(0);
    } else {
      // Transaction insert won -> campaign stayed USD and the committed tx is USD
      expect(finalCampaign?.currency).toBe("USD");
      expect(Number(finalCampaign?.spent_amount)).toBe(15);
      expect(finalTxs ?? []).toHaveLength(1);
      expect(finalTxs?.[0]?.currency).toBe("USD");
    }
  });
});
