import * as React from "react";
import { useParams } from "react-router-dom";
import { AppointmentForm } from "@/components/appointments/AppointmentForm";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type {
  AppointmentWithRelations,
  SalonSettings,
  Service,
  Staff,
} from "@/types/database";

export function EditAppointmentPage() {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = React.useState<{
    appointment: AppointmentWithRelations;
    staff: Staff[];
    services: Service[];
    settings: SalonSettings;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    Promise.all([
      fetch(`/api/appointments/${id}`, {
        cache: "no-store",
        signal: controller.signal,
      }).then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "الموعد غير موجود.");
        return json;
      }),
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
      .then(([apptRes, staffRes, servicesRes, settingsRes]) => {
        setState({
          appointment: apptRes.appointment,
          staff: staffRes.staff ?? [],
          services: servicesRes.services ?? [],
          settings: settingsRes.settings,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "تعذر تحميل الموعد.");
      });
    return () => controller.abort();
  }, [id]);

  if (error) return <PageError message={error} />;
  if (!state) return <PageLoader message="جاري تحميل بيانات الموعد..." />;

  return (
    <div>
      <PageHeader
        title="تعديل الموعد"
        subtitle={`تحديث بيانات موعد ${state.appointment.client?.full_name ?? ""}`}
      />
      <AppointmentForm
        staff={state.staff}
        services={state.services}
        settings={state.settings}
        existingAppointment={state.appointment}
      />
    </div>
  );
}
