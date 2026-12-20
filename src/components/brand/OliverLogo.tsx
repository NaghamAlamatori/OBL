import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

interface OliverLogoProps {
  compact?: boolean;
  className?: string;
}

export function OliverLogo({ compact = false, className }: OliverLogoProps) {
  if (compact) {
    return (
      <Link
        to="/"
        className={cn(
          "group inline-flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] rounded-[8px]",
          className
        )}
        aria-label="OLIVER BEAUTY LOUNGE — الصفحة الرئيسية"
      >
        <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden">
          <img
            src="/images/oliver-logo.jpg"
            alt="شعار OLIVER BEAUTY LOUNGE"
            className="size-full object-contain object-center"
          />
        </span>
        <span className="font-brand flex flex-col leading-none" dir="ltr">
          <span className="text-[15px] font-bold tracking-[0.16em] text-[var(--bronze)]">
            OLIVER
          </span>
          <span className="mt-0.5 text-[9px] font-medium tracking-[0.18em] text-[var(--text-muted)]">
            BEAUTY LOUNGE
          </span>
        </span>
      </Link>
    );
  }

  return (
    <Link
      to="/"
      className={cn(
        "group flex w-full flex-col items-center rounded-[8px] py-1 text-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2",
        className
      )}
      aria-label="OLIVER BEAUTY LOUNGE — الصفحة الرئيسية"
    >
      <div className="mb-2 flex size-12 shrink-0 items-center justify-center overflow-hidden">
        <img
          src="/images/oliver-logo.jpg"
          alt="شعار OLIVER BEAUTY LOUNGE"
          className="size-full object-contain object-center"
        />
      </div>
      <div className="font-brand flex flex-col items-center leading-none" dir="ltr">
        <span className="text-lg font-bold tracking-[0.22em] text-[var(--bronze)]">
          OLIVER
        </span>
        <span className="mt-1 text-[10px] font-medium tracking-[0.22em] text-[var(--text-muted)]">
          BEAUTY LOUNGE
        </span>
      </div>
    </Link>
  );
}
