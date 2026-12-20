import { AlertCircle, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";

export function PageLoader({ message = "جاري التحميل..." }: { message?: string }) {
  return (
    <Card>
      <CardContent className="flex items-center justify-center gap-3 p-12 text-sm font-medium text-[var(--text-muted)]">
        <Loader2
          className="size-5 motion-safe:animate-spin text-[var(--primary)]"
          aria-hidden="true"
        />
        <span>{message}</span>
      </CardContent>
    </Card>
  );
}

export function PageError({
  message,
  backTo = "/",
  backLabel = "العودة إلى التقويم",
}: {
  message: string;
  backTo?: string;
  backLabel?: string;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center justify-center gap-3 p-12 text-center">
        <AlertCircle className="size-7 text-[var(--danger-ink)]" aria-hidden="true" />
        <p className="text-sm font-semibold text-[var(--text-primary)]">{message}</p>
        <Link
          to={backTo}
          className="inline-flex min-h-10 items-center rounded-[8px] bg-[var(--primary-hover)] px-4 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-[var(--bronze)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        >
          {backLabel}
        </Link>
      </CardContent>
    </Card>
  );
}
