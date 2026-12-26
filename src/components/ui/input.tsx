import * as React from "react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => {
  return (
    <input
      type={type}
      className={cn(
        "flex h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 py-1.5 text-sm text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.03)] transition-colors placeholder:text-[#94A3B8] focus-visible:outline-none focus-visible:border-[#635BFF] focus-visible:ring-2 focus-visible:ring-[#635BFF]/20 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:opacity-60",
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Input.displayName = "Input";

export { Input };
