import * as React from "react";
import { SettingsView } from "@/components/settings/SettingsView";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type { SalonSettings, Staff } from "@/types/database";

export function SettingsPage() {
  const [state, setState] = React.useState<{
    settings: SalonSettings;
    staff: Staff[];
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
      .then(([setRes, staffRes]) => {
        setState({
          settings: setRes.settings,
          staff: staffRes.staff ?? [],
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("تعذر تحميل الإعدادات.");
      });
    return () => controller.abort();
  }, []);

  if (error) return <PageError message={error} />;
  if (!state) return <PageLoader message="جاري تحميل الإعدادات..." />;

  return (
    <SettingsView
      initialSettings={state.settings}
      initialStaff={state.staff}
    />
  );
}
