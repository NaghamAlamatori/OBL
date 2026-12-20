import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-0.5 text-xs font-medium transition-colors duration-150",
  {
    variants: {
      variant: {
        default: "bg-[var(--primary-soft)] text-[var(--bronze)]",
        gold: "border border-[var(--border-strong)] bg-[var(--primary-soft)] text-[var(--bronze)]",
        neutral: "bg-[var(--off-day-surface)] text-[var(--text-muted)]",
        success:
          "border border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success-ink)]",
        warning:
          "border border-[var(--warning)]/35 bg-[var(--warning-soft)] text-[var(--warning-ink)]",
        destructive:
          "border border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[var(--danger-ink)]",
        outline:
          "border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-primary)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
