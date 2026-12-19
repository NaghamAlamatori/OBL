import * as React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface HoldToConfirmButtonProps {
  onConfirm: () => void | Promise<void>;
  durationMs?: number;
  disabled?: boolean;
  loading?: boolean;
  label?: string;
  holdingLabel?: string;
  className?: string;
}

export function HoldToConfirmButton({
  onConfirm,
  durationMs = 5000,
  disabled = false,
  loading = false,
  label = "اضغط مطولاً للتأكيد (5 ثوانٍ)",
  holdingLabel = "استمر بالضغط...",
  className,
}: HoldToConfirmButtonProps) {
  const [holding, setHolding] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const rafRef = React.useRef<number | null>(null);
  const startTimeRef = React.useRef<number>(0);
  const triggeredRef = React.useRef(false);

  const stopHold = React.useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHolding(false);
    setProgress(0);
  }, []);

  React.useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const startHold = React.useCallback(() => {
    if (disabled || loading) return;
    triggeredRef.current = false;
    setHolding(true);
    startTimeRef.current = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setProgress(pct);

      if (elapsed >= durationMs) {
        if (!triggeredRef.current) {
          triggeredRef.current = true;
          stopHold();
          void onConfirm();
        }
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [disabled, loading, durationMs, onConfirm, stopHold]);

  const remainingSeconds = Math.max(
    1,
    Math.ceil(((100 - progress) / 100) * (durationMs / 1000))
  );

  return (
    <button
      type="button"
      disabled={disabled || loading}
      onPointerDown={startHold}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat && !holding) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") {
          stopHold();
        }
      }}
      className={cn(
        "relative inline-flex min-h-[42px] select-none items-center justify-center gap-2 overflow-hidden rounded-[8px] bg-[var(--danger-ink)] px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#7E3C39] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 start-0 bg-black/25 transition-none"
        style={{ width: `${progress}%` }}
      />
      <span className="relative z-10 inline-flex items-center gap-2">
        {loading && <Loader2 className="size-4 motion-safe:animate-spin" />}
        <span>
          {holding ? `${holdingLabel} (${remainingSeconds} ث)` : label}
        </span>
      </span>
    </button>
  );
}
