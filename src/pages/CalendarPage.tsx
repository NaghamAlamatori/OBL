import * as React from "react";
import { SalonCalendarDashboard } from "@/components/calendar/SalonCalendarDashboard";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type {
  AppointmentWithRelations,
  SalonSettings,
  Staff,
  StaffBreak,
  StaffOffDay,
  StaffScheduleDay,
} from "@/types/database";

interface CalendarResponse {
  appointments: AppointmentWithRelations[];
  offDays: StaffOffDay[];
  staff: Staff[];
  staffSchedules?: StaffScheduleDay[];
  staffBreaks?: StaffBreak[];
  settings: SalonSettings;
  stats: {
    todayAppointmentsCount: number;
    newClientsThisWeek: number;
    expectedTodayRevenue: number;
    staffOffTodayCount: number;
  } | null;
  today: string;
  birthdaysToday?: Array<{
    id: string;
    full_name: string;
    kind: "client" | "staff";
  }>;
}

export function CalendarPage() {
  const [data, setData] = React.useState<CalendarResponse | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    fetch("/api/calendar", {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "تعذر تحميل التقويم.");
        setData(json as CalendarResponse);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof Error ? err.message : "تعذر تحميل بيانات التقويم."
        );
      });
    return () => controller.abort();
  }, []);

  if (error) return <PageError message={error} />;
  if (!data) return <PageLoader message="جاري تحميل التقويم ولوحة التحكم..." />;

  return (
    <SalonCalendarDashboard
      initialAppointments={data.appointments}
      initialOffDays={data.offDays}
      initialStaff={data.staff}
      initialStaffSchedules={data.staffSchedules ?? []}
      initialStaffBreaks={data.staffBreaks ?? []}
      initialSettings={data.settings}
      initialStats={data.stats}
      initialToday={data.today}
      initialBirthdaysToday={data.birthdaysToday ?? []}
    />
  );
}
