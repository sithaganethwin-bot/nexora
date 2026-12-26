import { fetchProviders, fetchTransactions } from "@/lib/data";
import { ProvidersClient } from "@/components/providers/providers-client";
import { ProvidersErrorState } from "@/components/providers/providers-error-state";

export default async function ProvidersPage() {
  const [{ providers, error: providersError }, { balanceLogs, error: logsError }] =
    await Promise.all([fetchProviders(), fetchTransactions()]);

  const dbError = providersError || logsError;
  if (dbError) {
    return <ProvidersErrorState message={dbError} />;
  }

  return <ProvidersClient providers={providers} balanceLogs={balanceLogs} />;
}
