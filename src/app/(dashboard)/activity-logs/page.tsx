import { fetchActivityLogs } from "@/lib/data";
import { ActivityLogsClient } from "@/components/activity/activity-logs-client";
import { ReadErrorState } from "@/components/ui/read-error-state";

export default async function ActivityLogsPage() {
  const { logs, error } = await fetchActivityLogs(200);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
          Activity Logs
        </h1>
        <p className="mt-0.5 text-xs text-[#64748B]">
          Complete private audit trail of provider synchronizations, credential updates, audience edits, campaigns, and financial records.
        </p>
      </div>

      {error ? (
        <ReadErrorState
          title="Unable to load audit logs"
          message={error}
        />
      ) : (
        <ActivityLogsClient logs={logs} />
      )}
    </div>
  );
}
