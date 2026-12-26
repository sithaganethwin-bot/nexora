import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-[#635BFF]/20 bg-[#635BFF]/10 text-[#635BFF]",
        secondary: "border-[#E5E7EB] bg-[#F1F5F9] text-[#475569]",
        success: "border-[#16A34A]/20 bg-[#F0FDF4] text-[#15803D]",
        warning: "border-[#F59E0B]/25 bg-[#FFFBEB] text-[#B45309]",
        danger: "border-[#EF4444]/20 bg-[#FEF2F2] text-[#B91C1C]",
        outline: "border-[#E5E7EB] bg-white text-[#475569]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
