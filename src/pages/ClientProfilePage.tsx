import * as React from "react";
import { useParams } from "react-router-dom";
import { ClientProfileView } from "@/components/clients/ClientProfileView";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type {
  AppointmentWithRelations,
  Client,
  SalonSettings,
} from "@/types/database";

export function ClientProfilePage() {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = React.useState<{
    client: Client;
    stats: {
      totalAppointments: number;
      totalSpent: number;
      lastVisit: string | null;
    };
    appointments: AppointmentWithRelations[];
    settings: SalonSettings;
    today: string;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    Promise.all([
      fetch(`/api/clients/${id}`, {
        cache: "no-store",
        signal: controller.signal,
      }).then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "ملف العميل غير موجود.");
        return json;
      }),
      fetch("/api/settings", {
        cache: "no-store",
        signal: controller.signal,
      }).then((r) => r.json()),
    ])
      .then(([clientRes, settingsRes]) => {
        const settings: SalonSettings = settingsRes.settings;
        const today = new Intl.DateTimeFormat("en-CA", {
          timeZone: settings.timezone,
        }).format(new Date());
        setState({
          client: clientRes.client,
          stats: clientRes.stats,
          appointments: clientRes.appointments ?? [],
          settings,
          today,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "تعذر جلب ملف العميل.");
      });
    return () => controller.abort();
  }, [id]);

  if (error) {
    return (
      <PageError
        message={error}
        backTo="/clients"
        backLabel="العودة إلى دليل العملاء"
      />
    );
  }
  if (!state) return <PageLoader message="جاري تحميل ملف العميل..." />;

  return (
    <ClientProfileView
      initialClient={state.client}
      stats={state.stats}
      appointments={state.appointments}
      settings={state.settings}
      today={state.today}
    />
  );
}
