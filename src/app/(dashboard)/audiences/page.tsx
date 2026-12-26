import { fetchAudiences, fetchProviders } from "@/lib/data";
import { AudiencesClient } from "@/components/audiences/audiences-client";
import { ReadErrorState } from "@/components/ui/read-error-state";

export default async function AudiencesPage() {
  const [
    { audiences, error: audiencesError },
    { providers, error: providersError },
  ] = await Promise.all([fetchAudiences(), fetchProviders()]);

  const loadError = audiencesError ?? providersError;

  if (loadError) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
            Audiences
          </h1>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Independent Sri Lanka (LK) and Foreign audience targeting configurations.
          </p>
        </div>
        <ReadErrorState
          title="Unable to load audience configurations"
          message={loadError}
        />
      </div>
    );
  }

  return <AudiencesClient audiences={audiences} providers={providers} />;
}
