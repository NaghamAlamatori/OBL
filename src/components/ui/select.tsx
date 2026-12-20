import * as React from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectProps
  extends Omit<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    "onChange" | "value"
  > {
  value?: string;
  defaultValue?: string;
  required?: boolean;
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  children?: React.ReactNode;
}

interface ParsedOption {
  value: string;
  label: string;
  disabled?: boolean;
}

function parseOptions(children: React.ReactNode): ParsedOption[] {
  const options: ParsedOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === "option") {
      const props = child.props as {
        value?: string | number;
        disabled?: boolean;
        children?: React.ReactNode;
      };
      const val = props.value !== undefined ? String(props.value) : "";
      const label =
        typeof props.children === "string" || typeof props.children === "number"
          ? String(props.children)
          : React.Children.toArray(props.children)
              .map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : ""))
              .join("");
      options.push({
        value: val,
        label,
        disabled: props.disabled,
      });
    }
  });
  return options;
}

const Select = React.forwardRef<HTMLButtonElement, SelectProps>(
  (
    {
      className,
      children,
      value,
      defaultValue,
      onChange,
      disabled,
      id,
      name,
      "aria-label": ariaLabel,
      ...props
    },
    ref
  ) => {
    const [open, setOpen] = React.useState(false);
    const [internalValue, setInternalValue] = React.useState(
      defaultValue ?? ""
    );
    const containerRef = React.useRef<HTMLDivElement>(null);

    const options = React.useMemo(() => parseOptions(children), [children]);
    const currentValue = value !== undefined ? String(value) : internalValue;
    const selectedOption =
      options.find((o) => o.value === currentValue) ?? options[0];

    React.useEffect(() => {
      if (!open) return;
      const handleOutside = (e: MouseEvent) => {
        if (
          containerRef.current &&
          !containerRef.current.contains(e.target as Node)
        ) {
          setOpen(false);
        }
      };
      const handleEsc = (e: KeyboardEvent) => {
        if (e.key === "Escape") setOpen(false);
      };
      document.addEventListener("mousedown", handleOutside);
      window.addEventListener("keydown", handleEsc);
      return () => {
        document.removeEventListener("mousedown", handleOutside);
        window.removeEventListener("keydown", handleEsc);
      };
    }, [open]);

    const handleSelect = (optValue: string) => {
      if (value === undefined) {
        setInternalValue(optValue);
      }
      if (onChange) {
        const syntheticEvent = {
          target: { value: optValue, name: name ?? "", id: id ?? "" },
          currentTarget: { value: optValue, name: name ?? "", id: id ?? "" },
        } as unknown as React.ChangeEvent<HTMLSelectElement>;
        onChange(syntheticEvent);
      }
      setOpen(false);
    };

    return (
      <div ref={containerRef} className="relative w-full">
        <button
          ref={ref}
          id={id}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={ariaLabel}
          onClick={() => setOpen((prev) => !prev)}
          className={cn(
            "flex min-h-[42px] w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] py-2 ps-3.5 pe-3 text-start text-sm text-[var(--text-primary)] transition-colors duration-150 focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/25 disabled:cursor-not-allowed disabled:bg-[var(--surface-secondary)] disabled:opacity-70",
            className
          )}
          {...props}
        >
          <span className="truncate">{selectedOption?.label ?? ""}</span>
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150",
              open && "rotate-180"
            )}
            aria-hidden="true"
          />
        </button>

        {open && (
          <ul
            role="listbox"
            className="absolute top-full z-30 mt-1.5 max-h-60 w-full overflow-y-auto rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] p-1 shadow-[var(--shadow-dropdown)]"
          >
            {options.map((opt) => {
              const isSelected = opt.value === currentValue;
              return (
                <li key={`${opt.value}-${opt.label}`} role="presentation">
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onClick={() => handleSelect(opt.value)}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[6px] px-3 py-2 text-start text-sm transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
                      isSelected
                        ? "bg-[var(--primary-soft)] font-semibold text-[var(--bronze)]"
                        : "text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                    )}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && (
                      <Check className="size-3.5 shrink-0 text-[var(--bronze)]" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }
);
Select.displayName = "Select";

export { Select };
