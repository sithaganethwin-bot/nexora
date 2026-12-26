import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[12px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC]/60 px-6 py-12 text-center",
        className
      )}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#E5E7EB] bg-white text-[#64748B] shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <Icon className="h-5 w-5" />
      </div>
      <h4 className="text-sm font-semibold text-[#111827]">{title}</h4>
      <p className="mt-1 max-w-sm text-xs text-[#64748B] leading-relaxed">
        {description}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
