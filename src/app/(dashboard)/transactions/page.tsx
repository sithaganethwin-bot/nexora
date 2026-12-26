import {
  fetchCampaigns,
  fetchProviders,
  fetchTransactions,
} from "@/lib/data";
import { TransactionsClient } from "@/components/transactions/transactions-client";
import { TransactionsErrorState } from "@/components/transactions/transactions-error-state";

export default async function TransactionsPage() {
  const [
    { transactions, balanceLogs, error: txError },
    { providers, error: providersError },
    { campaigns, error: campaignsError },
  ] = await Promise.all([
    fetchTransactions(),
    fetchProviders(),
    fetchCampaigns(),
  ]);

  const readError = txError || providersError || campaignsError;
  if (readError) {
    return <TransactionsErrorState message={readError} />;
  }

  return (
    <TransactionsClient
      transactions={transactions}
      balanceLogs={balanceLogs}
      providers={providers}
      campaigns={campaigns}
    />
  );
}
