"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("NEXORA Error Boundary:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] text-[#EF4444]">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h2 className="text-base font-semibold text-[#111827]">
        Something went wrong
      </h2>
      <p className="mt-1 max-w-md text-xs text-[#64748B]">
        {error.message || "An unexpected error occurred while loading this view."}
      </p>
      <Button onClick={reset} variant="outline" size="sm" className="mt-4">
        <RefreshCw className="h-3.5 w-3.5" />
        Try again
      </Button>
    </div>
  );
}
