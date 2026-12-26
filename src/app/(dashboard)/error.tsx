"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("NEXORA Dashboard Error:", error);
  }, [error]);

  return (
    <Card className="mx-auto my-8 max-w-lg">
      <CardContent className="flex flex-col items-center p-8 text-center">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] text-[#EF4444]">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h2 className="text-sm font-semibold text-[#111827]">
          Unable to load dashboard data
        </h2>
        <p className="mt-1 text-xs text-[#64748B] leading-relaxed">
          {error.message ||
            "A database or network error occurred while fetching your workspace records."}
        </p>
        <Button onClick={reset} variant="outline" size="sm" className="mt-4">
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </Button>
      </CardContent>
    </Card>
  );
}
