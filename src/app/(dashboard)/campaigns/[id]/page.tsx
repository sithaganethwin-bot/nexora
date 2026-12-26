import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Globe2,
  Server,
  Wallet,
  ArrowLeftRight,
} from "lucide-react";
import { fetchCampaignById } from "@/lib/data";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { campaign, transactions } = await fetchCampaignById(id);

  if (!campaign) {
    notFound();
  }

  const remaining = Math.max(0, campaign.budget - campaign.spent_amount);
  const utilization =
    campaign.budget > 0
      ? Math.min(100, Math.round((campaign.spent_amount / campaign.budget) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link
            href="/campaigns"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#111827]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Campaigns
          </Link>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
              {campaign.name}
            </h1>
            <Badge className="capitalize">{campaign.status}</Badge>
          </div>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/transactions">Record Campaign Expense</Link>
        </Button>
      </div>

      {/* Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Budget</span>
              <Wallet className="h-4 w-4 text-[#635BFF]" />
            </div>
            <p className="mt-2 text-lg font-semibold tabular-nums">
              {formatCurrency(campaign.budget, campaign.currency)}
            </p>
            <p className="mt-1 text-[11px] text-[#64748B]">
              {utilization}% utilized ({formatCurrency(remaining, campaign.currency)} left)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Audience & Target</span>
              <Globe2 className="h-4 w-4 text-[#64748B]" />
            </div>
            <p className="mt-2 text-lg font-semibold">
              {campaign.audience_mode === "sri_lanka" ? "Sri Lanka" : "Foreign"} (
              {campaign.target_country})
            </p>
            <p className="mt-1 text-[11px] text-[#64748B] capitalize">
              {campaign.service_category.replace("_", " ")}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Preferred Provider</span>
              <Server className="h-4 w-4 text-[#64748B]" />
            </div>
            <p className="mt-2 text-base font-semibold truncate">
              {campaign.provider?.name ?? "Unassigned"}
            </p>
            <p className="mt-1 text-[11px] text-[#64748B]">
              Service: {campaign.service?.name ?? "Category level"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span>Schedule</span>
              <Calendar className="h-4 w-4 text-[#64748B]" />
            </div>
            <p className="mt-2 text-sm font-semibold">
              {formatDate(campaign.start_date)} → {formatDate(campaign.end_date)}
            </p>
            <p className="mt-1 text-[11px] text-[#64748B]">
              Created {formatDate(campaign.created_at)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Budget Progress + Notes */}
      <Card>
        <CardHeader>
          <CardTitle>Budget Monitoring</CardTitle>
          <CardDescription>
            Recorded spend against total allocated budget.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#111827] tabular-nums">
                Spent: {formatCurrency(campaign.spent_amount, campaign.currency)}
              </span>
              <span className="text-[#64748B] tabular-nums">
                Budget: {formatCurrency(campaign.budget, campaign.currency)}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
              <div
                className="h-full rounded-full bg-[#635BFF] transition-all"
                style={{ width: `${utilization}%` }}
              />
            </div>
          </div>

          {campaign.notes ? (
            <div className="rounded-[10px] border border-[#E5E7EB] bg-[#F8FAFC] p-3.5 text-xs text-[#475569]">
              <p className="mb-1 font-semibold text-[#111827]">Notes</p>
              <p className="whitespace-pre-wrap leading-relaxed">{campaign.notes}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Campaign Financial History */}
      <Card>
        <CardHeader>
          <CardTitle>Campaign Transactions</CardTitle>
          <CardDescription>
            Recorded expenses, refunds, and adjustments linked to this campaign.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {transactions.length === 0 ? (
            <EmptyState
              icon={ArrowLeftRight}
              title="No transactions recorded for this campaign"
              description="Record a campaign expense in Transactions and link it to this campaign to track actual expenditure."
              className="py-8"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell className="text-xs text-[#64748B]">
                      {formatDateTime(tx.occurred_at)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {tx.type.replace("_", " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {tx.provider?.name ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          tx.verification_source === "api_verified"
                            ? "success"
                            : "secondary"
                        }
                      >
                        {tx.verification_source === "api_verified"
                          ? "API Verified"
                          : "Manual"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatCurrency(tx.amount, tx.currency)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
