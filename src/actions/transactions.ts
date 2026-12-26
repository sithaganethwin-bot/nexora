"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedOwner } from "@/lib/supabase/server";

/**
 * Manual transaction input schema.
 * Note: verification_source is intentionally NOT accepted from clients.
 * The PostgreSQL RPC `record_manual_transaction` strictly enforces 'manual'.
 */
const TransactionSchema = z.object({
  type: z.enum(["top_up", "campaign_expense", "refund", "adjustment"]),
  provider_id: z.string().uuid().optional().nullable(),
  campaign_id: z.string().uuid().optional().nullable(),
  amount: z.coerce.number().positive("Amount must be greater than 0."),
  currency: z
    .string()
    .trim()
    .length(3, "Currency must be a 3-letter ISO code.")
    .transform((v) => v.toUpperCase()),
  reference_code: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  occurred_at: z.string().optional().nullable(),
  update_provider_balance: z.boolean().default(true),
});

const DeleteTransactionSchema = z.object({
  transactionId: z.string().uuid("Invalid transaction ID."),
});

interface RecordRpcRow {
  transaction_id: string;
  applied_to_provider_balance: boolean;
  applied_to_campaign_spend: boolean;
}

interface DeleteRpcRow {
  deleted_id: string;
  reversed_provider_balance: boolean;
  reversed_campaign_spend: boolean;
}

export async function recordTransactionAction(
  input: z.input<typeof TransactionSchema>
) {
  const parsed = TransactionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid transaction data.",
    };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return {
      ok: false as const,
      error: "Unauthorized or Supabase not configured.",
    };
  }

  const normalizedRef = parsed.data.reference_code?.trim() || null;
  const occurredAt = parsed.data.occurred_at
    ? new Date(parsed.data.occurred_at).toISOString()
    : new Date().toISOString();

  // Execute all financial mutations inside ONE atomic PostgreSQL transaction via RPC
  const { data, error } = await supabase.rpc("record_manual_transaction", {
    p_type: parsed.data.type,
    p_amount: parsed.data.amount,
    p_currency: parsed.data.currency,
    p_provider_id: parsed.data.provider_id || null,
    p_campaign_id: parsed.data.campaign_id || null,
    p_reference_code: normalizedRef,
    p_description: parsed.data.description || null,
    p_occurred_at: occurredAt,
    p_update_provider_balance: parsed.data.update_provider_balance,
  });

  if (error) {
    if (error.code === "40P01") {
      return {
        ok: false as const,
        error: "Another operation was processing at the same time. Please try again.",
      };
    }
    if (error.code === "23505") {
      return {
        ok: false as const,
        error: normalizedRef
          ? `Duplicate transaction blocked: reference code "${normalizedRef}" already exists.`
          : "Duplicate transaction blocked.",
      };
    }
    if (error.code === "42501") {
      return {
        ok: false as const,
        error: "Unauthorized: only the private workspace owner can record transactions.",
      };
    }
    if (error.code === "42883" || error.code === "PGRST202") {
      return {
        ok: false as const,
        error:
          "Database RPC `record_manual_transaction` is not installed yet. Apply migrations 0004 and 0005 first.",
      };
    }
    return {
      ok: false as const,
      error: error.message || "Failed to record transaction.",
    };
  }

  const row = (Array.isArray(data) ? data[0] : data) as RecordRpcRow | null;
  if (!row?.transaction_id) {
    return {
      ok: false as const,
      error: "Transaction RPC did not return a valid transaction ID.",
    };
  }

  revalidatePath("/");
  revalidatePath("/transactions");
  revalidatePath("/spending-analytics");
  revalidatePath("/providers");
  revalidatePath("/campaigns");

  return {
    ok: true as const,
    id: row.transaction_id,
    appliedToProviderBalance: row.applied_to_provider_balance,
    appliedToCampaignSpend: row.applied_to_campaign_spend,
  };
}

export async function deleteTransactionAction(transactionId: string) {
  const parsed = DeleteTransactionSchema.safeParse({ transactionId });
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid transaction ID.",
    };
  }

  const { supabase, user, configured } = await getAuthenticatedOwner();
  if (!configured || !supabase || !user) {
    return {
      ok: false as const,
      error: "Unauthorized or Supabase not configured.",
    };
  }

  // Execute deletion and conditional financial reversals inside ONE atomic PostgreSQL transaction
  const { data, error } = await supabase.rpc("delete_manual_transaction", {
    p_transaction_id: parsed.data.transactionId,
  });

  if (error) {
    if (error.code === "40P01") {
      return {
        ok: false as const,
        error: "Another operation was processing at the same time. Please try again.",
      };
    }
    if (error.code === "P0002" || error.code === "22023") {
      return {
        ok: false as const,
        error:
          error.message || "Transaction deletion rolled back due to integrity check.",
      };
    }
    if (error.code === "42501") {
      return {
        ok: false as const,
        error: "Unauthorized: only the private workspace owner can delete transactions.",
      };
    }
    if (error.code === "42883" || error.code === "PGRST202") {
      return {
        ok: false as const,
        error:
          "Database RPC `delete_manual_transaction` is not installed yet. Apply migrations 0004 and 0005 first.",
      };
    }
    return {
      ok: false as const,
      error: error.message || "Failed to delete transaction.",
    };
  }

  const row = (Array.isArray(data) ? data[0] : data) as DeleteRpcRow | null;
  if (!row?.deleted_id) {
    return {
      ok: false as const,
      error: "Transaction not found or already deleted.",
    };
  }

  revalidatePath("/");
  revalidatePath("/transactions");
  revalidatePath("/spending-analytics");
  revalidatePath("/providers");
  revalidatePath("/campaigns");

  return {
    ok: true as const,
    reversedProviderBalance: row.reversed_provider_balance,
    reversedCampaignSpend: row.reversed_campaign_spend,
  };
}
