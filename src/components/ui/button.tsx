import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/40 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50 cursor-pointer [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-[#635BFF] text-white shadow-[0_1px_2px_rgba(16,24,40,0.08)] hover:bg-[#5248E5] active:scale-[0.99]",
        secondary:
          "bg-[#F1F5F9] text-[#111827] hover:bg-[#E2E8F0] border border-[#E5E7EB]",
        outline:
          "border border-[#E5E7EB] bg-white text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:bg-[#F8FAFC] hover:border-[#CBD5E1]",
        ghost: "text-[#475569] hover:bg-[#F1F5F9] hover:text-[#111827]",
        destructive:
          "bg-[#EF4444] text-white shadow-[0_1px_2px_rgba(16,24,40,0.08)] hover:bg-[#DC2626]",
        link: "text-[#635BFF] underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-3.5 py-2",
        sm: "h-8 rounded-[8px] px-2.5 text-xs",
        lg: "h-10 rounded-[10px] px-5",
        icon: "h-9 w-9",
        "icon-sm": "h-8 w-8 rounded-[8px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
