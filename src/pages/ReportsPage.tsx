import * as React from "react";
import { ReportsDashboard } from "@/components/reports/ReportsDashboard";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type { ReportsSummary } from "@/lib/db/repositories/reports";
import type { SalonSettings, Staff } from "@/types/database";

export function ReportsPage() {
  const [state, setState] = React.useState<{
    summary: ReportsSummary;
    staff: Staff[];
    settings: SalonSettings;
    today: string;
    monthStart: string;
    monthEnd: string;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/settings", {
        cache: "no-store",
        signal: controller.signal,
      }).then((r) => r.json()),
      fetch("/api/staff", { cache: "no-store", signal: controller.signal }).then(
        (r) => r.json()
      ),
    ])
      .then(async ([setRes, staffRes]) => {
        const settings: SalonSettings = setRes.settings;
        const today = new Intl.DateTimeFormat("en-CA", {
          timeZone: settings.timezone,
        }).format(new Date());
        const [y, m] = today.split("-").map(Number);
        const monthStart = `${y}-${String(m).padStart(2, "0")}-01`;
        const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const monthEnd = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

        const repRes = await fetch(
          `/api/reports?from=${monthStart}&to=${monthEnd}`,
          { cache: "no-store", signal: controller.signal }
        ).then((r) => r.json());

        setState({
          summary: repRes.summary,
          staff: staffRes.staff ?? [],
          settings,
          today,
          monthStart,
          monthEnd,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("تعذر تحميل التقارير.");
      });
    return () => controller.abort();
  }, []);

  if (error) return <PageError message={error} />;
  if (!state) return <PageLoader message="جاري تحميل التقارير..." />;

  return (
    <ReportsDashboard
      initialSummary={state.summary}
      staff={state.staff}
      settings={state.settings}
      today={state.today}
      initialFrom={state.monthStart}
      initialTo={state.monthEnd}
    />
  );
}
