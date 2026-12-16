import { cn } from "@/lib/utils";

interface CurrencyTextProps {
  amount: number;
  symbol?: string;
  symbolClassName?: string;
  className?: string;
}

export function CurrencyText({
  amount,
  symbol = "ل.س",
  symbolClassName,
  className,
}: CurrencyTextProps) {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);

  return (
    <span className={cn("font-brand inline-flex items-baseline gap-1 tabular-nums", className)}>
      <span>{formatted}</span>
      <span
        className={cn(
          "font-sans text-[0.55em] font-semibold leading-none",
          symbolClassName
        )}
      >
        {symbol}
      </span>
    </span>
  );
}
