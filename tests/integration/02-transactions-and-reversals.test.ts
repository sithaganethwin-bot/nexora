import crypto from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createAuthenticatedTestClient,
  loadValidatedTestConfig,
} from "./helpers/client";

/**
 * Stage 2 — Atomic Transaction Recording, Exact Reversals & Duplicate Protection
 * Every test creates its own isolated fixtures so tests never depend on earlier test state.
 * Note: Automatic database cleanup is intentionally omitted pending review.
 */
describe("Stage 2.2 — Transactions, Exact Reversals & Duplicate Reference Protection", () => {
  let ownerClient: SupabaseClient;
  let ownerUserId: string;

  async function createIsolatedProvider(label: string, currency = "USD") {
    const tag = crypto.randomBytes(4).toString("hex");
    const { data, error } = await ownerClient
      .from("providers")
      .insert({
        owner_id: ownerUserId,
        name: `Stage2 ${label} ${tag}`,
        slug: `stage2-${label.toLowerCase()}-${tag}`,
        adapter_type: "provider_a",
        auth_header_name: "Authorization",
        currency,
        current_balance: 0,
        balance_source: "manual",
        connection_status: "unconfigured",
        health_status: "unknown",
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new Error(`Failed to create test provider (${label}): ${error?.message}`);
    }
    return { id: data.id, tag };
  }

  async function createIsolatedCampaign(
    label: string,
    providerId: string,
    currency = "USD"
  ) {
    const tag = crypto.randomBytes(4).toString("hex");
    const { data, error } = await ownerClient
      .from("campaigns")
      .insert({
        owner_id: ownerUserId,
        name: `Stage2 ${label} ${tag}`,
        audience_mode: "foreign",
        target_country: "US",
        service_category: "social_ads",
        preferred_provider_id: providerId,
        budget: 1000,
        spent_amount: 0,
        currency,
        status: "draft",
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new Error(`Failed to create test campaign (${label}): ${error?.message}`);
    }
    return { id: data.id, tag };
  }

  beforeAll(async () => {
    const config = loadValidatedTestConfig();
    const owner = await createAuthenticatedTestClient(config, "owner");
    ownerClient = owner.client;
    ownerUserId = owner.userId;
  });

  it("records a top_up, records a clamped campaign_expense, and reverses exact deltas cleanly", async () => {
    const prov = await createIsolatedProvider("clamp");
    const camp = await createIsolatedCampaign("clamp", prov.id);

    // 1. Top up +50.00 USD (balance: 0 -> 50)
    const topUpRes = await ownerClient.rpc("record_manual_transaction", {
      p_type: "top_up",
      p_amount: 50,
      p_currency: "USD",
      p_provider_id: prov.id,
      p_campaign_id: null,
      p_reference_code: `TOPUP-${prov.tag}`,
      p_description: "Initial test top-up",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: true,
    });
    expect(topUpRes.error).toBeNull();
    const topUpRow = Array.isArray(topUpRes.data)
      ? topUpRes.data[0]
      : topUpRes.data;
    expect(topUpRow.applied_to_provider_balance).toBe(true);

    // 2. Clamped campaign_expense of 80.00 USD (balance clamps 50 -> 0, delta = -50; campaign spent 0 -> 80)
    const expenseRes = await ownerClient.rpc("record_manual_transaction", {
      p_type: "campaign_expense",
      p_amount: 80,
      p_currency: "USD",
      p_provider_id: prov.id,
      p_campaign_id: camp.id,
      p_reference_code: `EXP-${prov.tag}`,
      p_description: "Clamped expense test",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: true,
    });
    expect(expenseRes.error).toBeNull();
    const expenseRow = Array.isArray(expenseRes.data)
      ? expenseRes.data[0]
      : expenseRes.data;
    expect(expenseRow.applied_to_provider_balance).toBe(true);
    expect(expenseRow.applied_to_campaign_spend).toBe(true);

    const { data: midProv } = await ownerClient
      .from("providers")
      .select("current_balance")
      .eq("id", prov.id)
      .single();
    const { data: midCamp } = await ownerClient
      .from("campaigns")
      .select("spent_amount")
      .eq("id", camp.id)
      .single();
    expect(Number(midProv?.current_balance)).toBe(0);
    expect(Number(midCamp?.spent_amount)).toBe(80);

    // 3. Delete clamped expense -> must restore EXACT 50.00 (not 80.00) and campaign spent to 0.00
    const deleteRes = await ownerClient.rpc("delete_manual_transaction", {
      p_transaction_id: expenseRow.transaction_id,
    });
    expect(deleteRes.error).toBeNull();

    const { data: restoredProv } = await ownerClient
      .from("providers")
      .select("current_balance")
      .eq("id", prov.id)
      .single();
    const { data: restoredCamp } = await ownerClient
      .from("campaigns")
      .select("spent_amount")
      .eq("id", camp.id)
      .single();
    expect(Number(restoredProv?.current_balance)).toBe(50);
    expect(Number(restoredCamp?.spent_amount)).toBe(0);
  });

  it("records a refund transaction and reverses its exact delta on deletion", async () => {
    const prov = await createIsolatedProvider("refund");

    const refundRes = await ownerClient.rpc("record_manual_transaction", {
      p_type: "refund",
      p_amount: 35.5,
      p_currency: "USD",
      p_provider_id: prov.id,
      p_campaign_id: null,
      p_reference_code: `REFUND-${prov.tag}`,
      p_description: "Provider refund test",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: true,
    });
    expect(refundRes.error).toBeNull();
    const refundRow = Array.isArray(refundRes.data)
      ? refundRes.data[0]
      : refundRes.data;
    expect(refundRow.applied_to_provider_balance).toBe(true);

    const { data: afterRefund } = await ownerClient
      .from("providers")
      .select("current_balance")
      .eq("id", prov.id)
      .single();
    expect(Number(afterRefund?.current_balance)).toBe(35.5);

    const delRes = await ownerClient.rpc("delete_manual_transaction", {
      p_transaction_id: refundRow.transaction_id,
    });
    expect(delRes.error).toBeNull();

    const { data: afterDelete } = await ownerClient
      .from("providers")
      .select("current_balance")
      .eq("id", prov.id)
      .single();
    expect(Number(afterDelete?.current_balance)).toBe(0);
  });

  it("enforces duplicate reference protection (23505) while allowing wildcards and multiple NULL/empty references", async () => {
    const tag = crypto.randomBytes(4).toString("hex");
    const baseRef = `REF_${tag}_A`;

    const first = await ownerClient.rpc("record_manual_transaction", {
      p_type: "adjustment",
      p_amount: 10,
      p_currency: "USD",
      p_provider_id: null,
      p_campaign_id: null,
      p_reference_code: baseRef,
      p_description: "First ref",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: false,
    });
    expect(first.error).toBeNull();

    // Case + whitespace duplicate must fail with 23505
    const dup = await ownerClient.rpc("record_manual_transaction", {
      p_type: "adjustment",
      p_amount: 10,
      p_currency: "USD",
      p_provider_id: null,
      p_campaign_id: null,
      p_reference_code: `  ${baseRef.toLowerCase()}  `,
      p_description: "Duplicate ref",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: false,
    });
    expect(dup.error?.code).toBe("23505");

    // Wildcard character (%) must NOT falsely collide with `_`
    const wildcardRef = await ownerClient.rpc("record_manual_transaction", {
      p_type: "adjustment",
      p_amount: 10,
      p_currency: "USD",
      p_provider_id: null,
      p_campaign_id: null,
      p_reference_code: `REF%${tag}%A`,
      p_description: "Wildcard non-duplicate",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: false,
    });
    expect(wildcardRef.error).toBeNull();

    // Multiple NULL and empty/whitespace-only reference_code values must all be allowed
    // per idx_transactions_owner_reference_unique (WHERE reference_code IS NOT NULL AND btrim(reference_code) <> '')
    for (const refVal of [null, null, "", "   "]) {
      const res = await ownerClient.rpc("record_manual_transaction", {
        p_type: "adjustment",
        p_amount: 5,
        p_currency: "USD",
        p_provider_id: null,
        p_campaign_id: null,
        p_reference_code: refVal,
        p_description: "Null/empty ref allowed",
        p_occurred_at: new Date().toISOString(),
        p_update_provider_balance: false,
      });
      expect(res.error).toBeNull();
    }
  });

  it("rolls back transaction deletion completely when reversing a top-up would produce a negative balance (22023)", async () => {
    const prov = await createIsolatedProvider("negrev");
    const camp = await createIsolatedCampaign("negrev", prov.id);

    // 1. Top up +50.00 (balance: 0 -> 50)
    const topUpRes = await ownerClient.rpc("record_manual_transaction", {
      p_type: "top_up",
      p_amount: 50,
      p_currency: "USD",
      p_provider_id: prov.id,
      p_campaign_id: null,
      p_reference_code: `NEG-TOPUP-${prov.tag}`,
      p_description: "Top-up for negative reversal test",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: true,
    });
    expect(topUpRes.error).toBeNull();
    const topUpId = (Array.isArray(topUpRes.data) ? topUpRes.data[0] : topUpRes.data)
      .transaction_id;

    // 2. Spend 30.00 (balance: 50 -> 20)
    const spendRes = await ownerClient.rpc("record_manual_transaction", {
      p_type: "campaign_expense",
      p_amount: 30,
      p_currency: "USD",
      p_provider_id: prov.id,
      p_campaign_id: camp.id,
      p_reference_code: `NEG-SPEND-${prov.tag}`,
      p_description: "Spend before negative reversal test",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: true,
    });
    expect(spendRes.error).toBeNull();

    // 3. Deleting +50.00 from 20.00 balance would yield -30.00 -> must fail with 22023 and roll back
    const failDel = await ownerClient.rpc("delete_manual_transaction", {
      p_transaction_id: topUpId,
    });
    expect(failDel.error?.code).toBe("22023");

    // Confirm transaction row still exists and balance is still 20.00
    const { data: stillExists } = await ownerClient
      .from("transactions")
      .select("id")
      .eq("id", topUpId)
      .single();
    const { data: unchangedProv } = await ownerClient
      .from("providers")
      .select("current_balance")
      .eq("id", prov.id)
      .single();
    expect(stillExists?.id).toBe(topUpId);
    expect(Number(unchangedProv?.current_balance)).toBe(20);
  });

  it("blocks deletion and rolls back when provider was API-synced after the manual transaction (22023)", async () => {
    const prov = await createIsolatedProvider("apisync");

    // 1. Record manual top-up (+50.00)
    const topUpRes = await ownerClient.rpc("record_manual_transaction", {
      p_type: "top_up",
      p_amount: 50,
      p_currency: "USD",
      p_provider_id: prov.id,
      p_campaign_id: null,
      p_reference_code: `SYNC-GUARD-${prov.tag}`,
      p_description: "Manual tx prior to API sync",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: true,
    });
    expect(topUpRes.error).toBeNull();
    const txId = (Array.isArray(topUpRes.data) ? topUpRes.data[0] : topUpRes.data)
      .transaction_id;

    // 2. Mark provider as API-verified (authorized owner UPDATE on public.providers)
    const syncStamp = new Date(Date.now() + 2000).toISOString();
    const { error: syncErr } = await ownerClient
      .from("providers")
      .update({
        balance_source: "api_verified",
        last_balance_sync_at: syncStamp,
      })
      .eq("id", prov.id);
    expect(syncErr).toBeNull();

    // 3. Attempting to delete the older manual tx must fail with 22023 and roll back
    const delRes = await ownerClient.rpc("delete_manual_transaction", {
      p_transaction_id: txId,
    });
    expect(delRes.error?.code).toBe("22023");

    const { data: stillExists } = await ownerClient
      .from("transactions")
      .select("id")
      .eq("id", txId)
      .single();
    const { data: unchangedProv } = await ownerClient
      .from("providers")
      .select("current_balance, balance_source")
      .eq("id", prov.id)
      .single();
    expect(stillExists?.id).toBe(txId);
    expect(Number(unchangedProv?.current_balance)).toBe(50);
    expect(unchangedProv?.balance_source).toBe("api_verified");
  });
});
