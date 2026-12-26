import {
  fetchAudiences,
  fetchCampaigns,
  fetchProviders,
  fetchServicesAndMappings,
} from "@/lib/data";
import { CampaignsClient } from "@/components/campaigns/campaigns-client";
import { CampaignsErrorState } from "@/components/campaigns/campaigns-error-state";

export default async function CampaignsPage() {
  const [
    { campaigns, error: campaignsError },
    { audiences },
    { providers, error: providersError },
    { services, error: servicesError },
  ] = await Promise.all([
    fetchCampaigns(),
    fetchAudiences(),
    fetchProviders(),
    fetchServicesAndMappings(),
  ]);

  const readError = campaignsError || providersError || servicesError;
  if (readError) {
    return <CampaignsErrorState message={readError} />;
  }

  return (
    <CampaignsClient
      campaigns={campaigns}
      audiences={audiences}
      providers={providers}
      services={services}
    />
  );
}
