"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface TransactionsErrorStateProps {
  message: string;
}

export function TransactionsErrorState({ message }: TransactionsErrorStateProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  function handleRetry() {
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
          Transactions & Finances
        </h1>
        <p className="mt-0.5 text-xs text-[#64748B]">
          Track manually recorded top-ups, campaign expenses, refunds, adjustments, and verified vs. manual provider balances.
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] text-[#EF4444]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h2 className="text-sm font-semibold text-[#111827]">
            Unable to load financial records
          </h2>
          <p className="mt-1 max-w-md text-xs text-[#64748B] leading-relaxed">
            A database or network error occurred while fetching transactions and balance history:
          </p>
          <p className="mt-2 max-w-lg rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
            {message}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={handleRetry}
            disabled={isPending}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isPending ? "animate-spin" : ""}`}
            />
            {isPending ? "Retrying..." : "Retry"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
