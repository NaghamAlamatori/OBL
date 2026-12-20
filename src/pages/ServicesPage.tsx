import * as React from "react";
import { ServicesDirectory } from "@/components/services/ServicesDirectory";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type { SalonSettings, Service } from "@/types/database";

export function ServicesPage() {
  const [state, setState] = React.useState<{
    services: Service[];
    settings: SalonSettings;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/services", {
        cache: "no-store",
        signal: controller.signal,
      }).then((r) => r.json()),
      fetch("/api/settings", {
        cache: "no-store",
        signal: controller.signal,
      }).then((r) => r.json()),
    ])
      .then(([svcRes, setRes]) => {
        setState({
          services: svcRes.services ?? [],
          settings: setRes.settings,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("تعذر تحميل قائمة الخدمات.");
      });
    return () => controller.abort();
  }, []);

  if (error) return <PageError message={error} />;
  if (!state) return <PageLoader message="جاري تحميل الخدمات..." />;

  return (
    <ServicesDirectory
      initialServices={state.services}
      settings={state.settings}
    />
  );
}
