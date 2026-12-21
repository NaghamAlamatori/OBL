import * as React from "react";
import { useParams } from "react-router-dom";
import { StaffProfileView } from "@/components/staff/StaffProfileView";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type {
  AppointmentWithRelations,
  SalonSettings,
  Staff,
  StaffBreak,
  StaffOffDay,
  StaffScheduleDay,
} from "@/types/database";

export function StaffProfilePage() {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = React.useState<{
    staff: Staff;
    stats: {
      totalAppointments: number;
      completedAppointments: number;
      cancelledAppointments: number;
      noShowAppointments: number;
      totalRevenue: number;
    };
    appointments: AppointmentWithRelations[];
    offDays: StaffOffDay[];
    schedules: StaffScheduleDay[];
    breaks: StaffBreak[];
    settings: SalonSettings;
    today: string;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    Promise.all([
      fetch(`/api/staff/${id}`, {
        cache: "no-store",
        signal: controller.signal,
      }).then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "ملف الموظف غير موجود.");
        return json;
      }),
      fetch("/api/settings", {
        cache: "no-store",
        signal: controller.signal,
      }).then((r) => r.json()),
    ])
      .then(([staffRes, settingsRes]) => {
        const settings: SalonSettings = settingsRes.settings;
        const today = new Intl.DateTimeFormat("en-CA", {
          timeZone: settings.timezone,
        }).format(new Date());
        setState({
          staff: staffRes.staff,
          stats: staffRes.stats,
          appointments: staffRes.appointments ?? [],
          offDays: staffRes.offDays ?? [],
          schedules: staffRes.schedules ?? [],
          breaks: staffRes.breaks ?? [],
          settings,
          today,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "تعذر جلب ملف الموظف.");
      });
    return () => controller.abort();
  }, [id]);

  if (error) {
    return (
      <PageError
        message={error}
        backTo="/staff"
        backLabel="العودة إلى الموظفين"
      />
    );
  }
  if (!state) return <PageLoader message="جاري تحميل ملف الموظف..." />;

  return (
    <StaffProfileView
      initialStaff={state.staff}
      stats={state.stats}
      appointments={state.appointments}
      offDays={state.offDays}
      initialSchedules={state.schedules}
      initialBreaks={state.breaks}
      settings={state.settings}
      today={state.today}
    />
  );
}
