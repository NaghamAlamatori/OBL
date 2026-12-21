import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { AppointmentForm } from "@/components/appointments/AppointmentForm";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type { SalonSettings, Service, Staff } from "@/types/database";

export function NewAppointmentPage() {
  const [searchParams] = useSearchParams();
  const dateParam = searchParams.get("date");
  const timeParam = searchParams.get("time");
  const staffIdParam = searchParams.get("staffId");
  const modeParam = searchParams.get("mode");

  const initialDate =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : undefined;
  const initialTime =
    timeParam && /^\d{2}:\d{2}$/.test(timeParam) ? timeParam : undefined;
  const initialStaffId = staffIdParam?.trim() || undefined;
  const initialMode =
    modeParam === "offday"
      ? "offday"
      : modeParam === "break"
        ? "break"
        : "appointment";

  const [state, setState] = React.useState<{
    staff: Staff[];
    services: Service[];
    settings: SalonSettings;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/staff", { cache: "no-store", signal: controller.signal }).then(
        (r) => r.json()
      ),
      fetch("/api/services?activeOnly=true", {
        cache: "no-store",
        signal: controller.signal,
      }).then((r) => r.json()),
      fetch("/api/settings", {
        cache: "no-store",
        signal: controller.signal,
      }).then((r) => r.json()),
    ])
      .then(([staffRes, servicesRes, settingsRes]) => {
        setState({
          staff: staffRes.staff ?? [],
          services: servicesRes.services ?? [],
          settings: settingsRes.settings,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("تعذر تحميل بيانات الحجز.");
      });
    return () => controller.abort();
  }, []);

  if (error) return <PageError message={error} />;
  if (!state) return <PageLoader message="جاري تجهيز نموذج الموعد..." />;

  return (
    <div>
      <PageHeader
        title="حجز موعد أو يوم عطلة"
        subtitle="إضافة موعد جديد أو تسجيل إجازة للموظف مع التحقق الفوري من التوفر"
        breadcrumbs={[{ label: "التقويم", href: "/" }, { label: "موعد جديد" }]}
      />
      <AppointmentForm
        staff={state.staff}
        services={state.services}
        settings={state.settings}
        initialDate={initialDate}
        initialTime={initialTime}
        initialStaffId={initialStaffId}
        initialMode={initialMode}
      />
    </div>
  );
}
