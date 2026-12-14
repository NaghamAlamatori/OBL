import * as React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { OffDayForm } from "@/components/off-days/OffDayForm";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import { toArabicDigits } from "@/lib/utils";
import type { Staff, StaffOffDay } from "@/types/database";

export function NewOffDayPage() {
  const [searchParams] = useSearchParams();
  const dateParam = searchParams.get("date");
  const initialDate =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : undefined;

  const [state, setState] = React.useState<{
    staff: Staff[];
    offDays: StaffOffDay[];
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/staff", { cache: "no-store", signal: controller.signal }).then(
        (r) => r.json()
      ),
      fetch("/api/off-days", {
        cache: "no-store",
        signal: controller.signal,
      }).then((r) => r.json()),
    ])
      .then(([staffRes, offRes]) => {
        setState({
          staff: staffRes.staff ?? [],
          offDays: offRes.offDays ?? [],
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("تعذر تحميل بيانات الإجازات.");
      });
    return () => controller.abort();
  }, []);

  if (error) return <PageError message={error} />;
  if (!state) return <PageLoader message="جاري تحميل أيام العطلة..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="إدارة أيام العطلة"
        subtitle="تسجيل إجازة ليوم واحد أو عدة أيام مع التحقق التلقائي من المواعيد المتأثرة"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <OffDayForm staff={state.staff} initialDate={initialDate} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">الإجازات المسجلة</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {state.offDays.length === 0 ? (
              <p className="text-xs text-taupe-ink">لا توجد إجازات مسجلة حالياً.</p>
            ) : (
              state.offDays.slice(0, 12).map((off) => (
                <Link
                  key={off.id}
                  to={`/off-days/${off.id}/edit`}
                  className="block rounded-xl border border-border bg-ivory/60 p-3 text-xs transition-colors hover:bg-ivory-soft"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-espresso">
                      {off.staff?.full_name}
                    </span>
                    <Badge variant="neutral">يوم عطلة</Badge>
                  </div>
                  <p className="mt-1 tabular-nums text-[var(--text-muted)] bidi-ltr">
                    {toArabicDigits(off.start_date)} → {toArabicDigits(off.end_date)}
                  </p>
                  {off.notes && (
                    <p className="mt-1 truncate text-espresso/80">
                      {off.notes}
                    </p>
                  )}
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
