import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createAuthenticatedTestClient,
  createIsolatedAnonClient,
  loadValidatedTestConfig,
  type IntegrationTestConfig,
} from "./helpers/client";

/**
 * Stage 2 — Authorization, Owner Isolation & Direct DML Restrictions
 * Note: Automatic database cleanup is intentionally omitted pending review.
 */
describe("Stage 2.1 — Authorization & Direct Transaction DML Restrictions", () => {
  let config: IntegrationTestConfig;
  let ownerClient: SupabaseClient;
  let ownerUserId: string;
  let nonOwnerClient: SupabaseClient;
  let anonClient: SupabaseClient;

  beforeAll(async () => {
    config = loadValidatedTestConfig();
    anonClient = createIsolatedAnonClient(config);
    const owner = await createAuthenticatedTestClient(config, "owner");
    ownerClient = owner.client;
    ownerUserId = owner.userId;
    const nonOwner = await createAuthenticatedTestClient(config, "non_owner");
    nonOwnerClient = nonOwner.client;
  });

  it("allows workspace owner to SELECT from public.transactions", async () => {
    const { error } = await ownerClient
      .from("transactions")
      .select("id")
      .limit(1);

    expect(error).toBeNull();
  });

  it("blocks direct PostgREST INSERT on public.transactions for workspace owner (42501)", async () => {
    const { error } = await ownerClient.from("transactions").insert({
      owner_id: ownerUserId,
      type: "top_up",
      amount: 10,
      currency: "USD",
      verification_source: "manual",
    });

    expect(error).not.toBeNull();
    expect(error?.code).toBe("42501");
  });

  it("blocks direct PostgREST UPDATE on public.transactions for workspace owner (42501)", async () => {
    const { error } = await ownerClient
      .from("transactions")
      .update({ amount: 9999 })
      .eq("owner_id", ownerUserId);

    expect(error).not.toBeNull();
    expect(error?.code).toBe("42501");
  });

  it("blocks direct PostgREST DELETE on public.transactions for workspace owner (42501)", async () => {
    const { error } = await ownerClient
      .from("transactions")
      .delete()
      .eq("owner_id", ownerUserId);

    expect(error).not.toBeNull();
    expect(error?.code).toBe("42501");
  });

  it("blocks non-owner authenticated user from record_manual_transaction (42501)", async () => {
    const { error } = await nonOwnerClient.rpc("record_manual_transaction", {
      p_type: "top_up",
      p_amount: 10,
      p_currency: "USD",
      p_provider_id: null,
      p_campaign_id: null,
      p_reference_code: null,
      p_description: "Non-owner attempt",
      p_occurred_at: new Date().toISOString(),
      p_update_provider_balance: false,
    });

    expect(error).not.toBeNull();
    expect(error?.code).toBe("42501");
  });

  it("blocks non-owner authenticated user from delete_manual_transaction (42501)", async () => {
    const { error } = await nonOwnerClient.rpc("delete_manual_transaction", {
      p_transaction_id: "00000000-0000-4000-8000-000000000000",
    });

    expect(error).not.toBeNull();
    expect(error?.code).toBe("42501");
  });

  it("isolates non-owner SELECT queries to 0 rows across providers, campaigns, and transactions", async () => {
    const [providersRes, campaignsRes, txRes] = await Promise.all([
      nonOwnerClient.from("providers").select("id"),
      nonOwnerClient.from("campaigns").select("id"),
      nonOwnerClient.from("transactions").select("id"),
    ]);

    expect(providersRes.error).toBeNull();
    expect(providersRes.data).toEqual([]);

    expect(campaignsRes.error).toBeNull();
    expect(campaignsRes.data).toEqual([]);

    expect(txRes.error).toBeNull();
    expect(txRes.data).toEqual([]);
  });

  it("blocks anonymous access to public.transactions and both RPCs (42501)", async () => {
    const [selectRes, recordRes, deleteRes] = await Promise.all([
      anonClient.from("transactions").select("id").limit(1),
      anonClient.rpc("record_manual_transaction", {
        p_type: "top_up",
        p_amount: 10,
        p_currency: "USD",
      }),
      anonClient.rpc("delete_manual_transaction", {
        p_transaction_id: "00000000-0000-4000-8000-000000000000",
      }),
    ]);

    expect(selectRes.error?.code).toBe("42501");
    expect(recordRes.error?.code).toBe("42501");
    expect(deleteRes.error?.code).toBe("42501");
  });
});
