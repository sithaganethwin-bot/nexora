import { fetchServicesAndMappings } from "@/lib/data";
import { ServicesClient } from "@/components/services/services-client";
import { ServicesErrorState } from "@/components/services/services-error-state";

export default async function ServicesPage() {
  const { services, mappings, providers, error } =
    await fetchServicesAndMappings();

  if (error) {
    return <ServicesErrorState message={error} />;
  }

  return (
    <ServicesClient
      services={services}
      mappings={mappings}
      providers={providers}
    />
  );
}
