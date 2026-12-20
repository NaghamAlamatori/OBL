import * as React from "react";
import { cn } from "@/lib/utils";

export type LabelProps = React.LabelHTMLAttributes<HTMLLabelElement>;

function renderWithRedAsterisk(children: React.ReactNode): React.ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child === "string" && child.includes("*")) {
      const parts = child.split("*");
      return parts.map((part, idx) => (
        <React.Fragment key={idx}>
          {part}
          {idx < parts.length - 1 && (
            <span className="text-[var(--danger-ink)]" aria-hidden="true">
              *
            </span>
          )}
        </React.Fragment>
      ));
    }
    return child;
  });
}

const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, children, ...props }, ref) => (
    <label
      ref={ref}
      className={cn(
        "block text-xs font-medium leading-snug text-[var(--text-primary)] peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
        className
      )}
      {...props}
    >
      {renderWithRedAsterisk(children)}
    </label>
  )
);
Label.displayName = "Label";

export { Label };
