import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[8px] text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--primary-hover)] text-white hover:bg-[var(--bronze)]",
        secondary:
          "border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]",
        outline:
          "border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]",
        ghost:
          "text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]",
        gold: "border border-[var(--border-strong)] bg-[var(--primary-soft)] text-[var(--bronze)] hover:bg-[var(--border)]",
        destructive:
          "bg-[var(--danger-ink)] text-white hover:bg-[#7E3C39]",
      },
      size: {
        default: "min-h-[42px] px-4 py-2",
        sm: "min-h-9 rounded-[6px] px-3 py-1.5 text-xs",
        lg: "min-h-12 px-6 py-2.5 text-[15px]",
        icon: "size-10 rounded-[8px]",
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
    VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
