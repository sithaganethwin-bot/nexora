import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActivityEntityType, ActivitySeverity } from "@/types/database";

export async function logActivity(
  supabase: SupabaseClient,
  ownerId: string,
  params: {
    entityType: ActivityEntityType;
    entityId?: string | null;
    action: string;
    severity?: ActivitySeverity;
    message: string;
    metadata?: Record<string, unknown>;
  }
) {
  try {
    await supabase.from("activity_logs").insert({
      owner_id: ownerId,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      action: params.action,
      severity: params.severity ?? "info",
      message: params.message,
      metadata: params.metadata ?? {},
    });
  } catch {
    // Activity logging should not crash the primary operation
  }
}
