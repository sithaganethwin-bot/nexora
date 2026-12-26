"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface ReadErrorStateProps {
  title: string;
  description?: string;
  message: string;
}

export function ReadErrorState({
  title,
  description = "A database or network error occurred while loading this page. Your records have not been modified.",
  message,
}: ReadErrorStateProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  function handleRetry() {
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <Card className="border-[#FECACA]">
      <CardContent className="flex flex-col items-center justify-center py-12 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#FEF2F2] text-[#DC2626]">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h2 className="text-sm font-semibold text-[#111827]">{title}</h2>
        <p className="mt-1 max-w-md text-xs text-[#64748B]">{description}</p>
        <p className="mt-2 max-w-lg rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 font-mono text-[11px] text-[#B91C1C]">
          {message}
        </p>
        <Button
          size="sm"
          variant="outline"
          className="mt-4"
          onClick={handleRetry}
          disabled={isPending}
        >
          {isPending ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Retrying...
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </>
          )}
        </Button>
      </CardContent>
    </Card>
  );
}
