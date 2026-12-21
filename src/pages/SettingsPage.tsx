import * as React from "react";
import { SettingsView } from "@/components/settings/SettingsView";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import { useSalonRealtime } from "@/hooks/useSalonRealtime";
import type { SalonSettings, Staff } from "@/types/database";

export function SettingsPage() {
  const [state, setState] = React.useState<{
    settings: SalonSettings;
    staff: Staff[];
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const refreshSettingsData = React.useCallback(async (signal?: AbortSignal) => {
    const [setRes, staffRes] = await Promise.all([
      fetch("/api/settings", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
        signal,
      }).then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "تعذر تحميل الإعدادات.");
        return json;
      }),
      fetch("/api/staff", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
        signal,
      }).then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "تعذر تحميل الموظفين.");
        return json;
      }),
    ]);
    setState({
      settings: setRes.settings,
      staff: staffRes.staff ?? [],
    });
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/settings", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
        signal: controller.signal,
      }).then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "تعذر تحميل الإعدادات.");
        return json;
      }),
      fetch("/api/staff", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
        signal: controller.signal,
      }).then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "تعذر تحميل الموظفين.");
        return json;
      }),
    ])
      .then(([setRes, staffRes]) => {
        setState({
          settings: setRes.settings,
          staff: staffRes.staff ?? [],
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "تعذر تحميل الإعدادات.");
      });
    return () => controller.abort();
  }, []);

  useSalonRealtime(() => {
    void refreshSettingsData().catch(() => {});
  });

  if (error) return <PageError message={error} />;
  if (!state) return <PageLoader message="جاري تحميل الإعدادات..." />;

  return (
    <SettingsView
      initialSettings={state.settings}
      initialStaff={state.staff}
    />
  );
}
