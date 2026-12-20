import * as React from "react";
import { useParams } from "react-router-dom";
import { AppointmentDetailsView } from "@/components/appointments/AppointmentDetailsView";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type { AppointmentWithRelations, SalonSettings } from "@/types/database";

export function AppointmentDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = React.useState<{
    appointment: AppointmentWithRelations;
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
      fetch("/api/settings", {
        cache: "no-store",
        signal: controller.signal,
      }).then((r) => r.json()),
    ])
      .then(([apptRes, settingsRes]) => {
        setState({
          appointment: apptRes.appointment,
          settings: settingsRes.settings,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "تعذر جلب تفاصيل الموعد.");
      });
    return () => controller.abort();
  }, [id]);

  if (error) return <PageError message={error} />;
  if (!state) return <PageLoader message="جاري تحميل تفاصيل الموعد..." />;

  return (
    <AppointmentDetailsView
      appointment={state.appointment}
      settings={state.settings}
    />
  );
}
