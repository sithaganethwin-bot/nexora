import crypto from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createAuthenticatedTestClient,
  loadValidatedTestConfig,
} from "./helpers/client";

/**
 * Stage 2 — Provider & Campaign Currency Immutability and ON DELETE RESTRICT
 * Note: Automatic database cleanup is intentionally omitted pending review.
 */
describe("Stage 2.3 — Currency Integrity & Deletion Restrictions", () => {
  let ownerClient: SupabaseClient;
  let ownerUserId: string;
  let lkrProviderId: string;
  let lkrCampaignId: string;
  const runTag = crypto.randomBytes(4).toString("hex");

  beforeAll(async () => {
    const config = loadValidatedTestConfig();
    const owner = await createAuthenticatedTestClient(config, "owner");
    ownerClient = owner.client;
    ownerUserId = owner.userId;

    const { data: provider, error: provErr } = await ownerClient
      .from("providers")
      .insert({
        owner_id: ownerUserId,
        name: `Stage2 LKR Provider ${runTag}`,
        slug: `stage2-lkr-prov-${runTag}`,
        adapter_type: "provider_b",
        auth_header_name: "X-API-Key",
        currency: "LKR",
        current_balance: 0,
        balance_source: "manual",
        connection_status: "unconfigured",
        health_status: "unknown",
      })
      .select("id")
      .single();
    if (provErr || !provider) {
      throw new Error(`Failed to create LKR test provider: ${provErr?.message}`);
    }
    lkrProviderId = provider.id;

    const { data: campaign, error: campErr } = await ownerClient
      .from("campaigns")
      .insert({
        owner_id: ownerUserId,
        name: `Stage2 LKR Campaign ${runTag}`,
        audience_mode: "sri_lanka",
        target_country: "LK",
        service_category: "paid_search",
        preferred_provider_id: lkrProviderId,
        budget: 50000,
        spent_amount: 0,
        currency: "LKR",
        status: "draft",
      })
      .select("id")
      .single();
    if (campErr || !campaign) {
      throw new Error(`Failed to create LKR test campaign: ${campErr?.message}`);
    }
    lkrCampaignId = campaign.id;
  });

  it("rejects provider currency mismatch on transaction insert (22023)", async () => {
    const res = await ownerClient.rpc("record_manual_transaction", {
      p_type: "top_up",
      p_amount: 100,
      p_currency: "USD",
      p_provider_id: lkrProviderId,
      p_campaign_id: null,
      p_reference_code: null,
      p_description: "Mismatched provider currency",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: true,
    });

    expect(res.error?.code).toBe("22023");
  });

  it("rejects campaign currency mismatch on transaction insert (22023)", async () => {
    const res = await ownerClient.rpc("record_manual_transaction", {
      p_type: "campaign_expense",
      p_amount: 100,
      p_currency: "USD",
      p_provider_id: null,
      p_campaign_id: lkrCampaignId,
      p_reference_code: null,
      p_description: "Mismatched campaign currency",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: false,
    });

    expect(res.error?.code).toBe("22023");
  });

  it("blocks provider and campaign currency changes and deletions once a linked transaction exists", async () => {
    const validTx = await ownerClient.rpc("record_manual_transaction", {
      p_type: "campaign_expense",
      p_amount: 1000,
      p_currency: "LKR",
      p_provider_id: lkrProviderId,
      p_campaign_id: lkrCampaignId,
      p_reference_code: `LKR-TX-${runTag}`,
      p_description: "Valid LKR transaction",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: true,
    });
    expect(validTx.error).toBeNull();

    // Provider currency change -> 22023
    const provCurrencyRes = await ownerClient
      .from("providers")
      .update({ currency: "USD" })
      .eq("id", lkrProviderId);
    expect(provCurrencyRes.error?.code).toBe("22023");

    // Campaign currency change -> 22023
    const campCurrencyRes = await ownerClient
      .from("campaigns")
      .update({ currency: "USD" })
      .eq("id", lkrCampaignId);
    expect(campCurrencyRes.error?.code).toBe("22023");

    // Provider deletion -> 23503 (ON DELETE RESTRICT)
    const provDeleteRes = await ownerClient
      .from("providers")
      .delete()
      .eq("id", lkrProviderId);
    expect(provDeleteRes.error?.code).toBe("23503");

    // Campaign deletion -> 23503 (ON DELETE RESTRICT)
    const campDeleteRes = await ownerClient
      .from("campaigns")
      .delete()
      .eq("id", lkrCampaignId);
    expect(campDeleteRes.error?.code).toBe("23503");
  });
});
