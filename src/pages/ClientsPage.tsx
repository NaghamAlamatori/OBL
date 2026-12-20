import * as React from "react";
import { ClientsDirectory } from "@/components/clients/ClientsDirectory";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type { ClientWithSummary } from "@/lib/db/repositories/clients";

export function ClientsPage() {
  const [clients, setClients] = React.useState<ClientWithSummary[] | null>(
    null
  );
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    fetch("/api/clients", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "تعذر تحميل العملاء.");
        setClients(json.clients ?? []);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "تعذر تحميل العملاء.");
      });
    return () => controller.abort();
  }, []);

  if (error) return <PageError message={error} />;
  if (!clients) return <PageLoader message="جاري تحميل دليل العملاء..." />;

  return <ClientsDirectory initialClients={clients} />;
}
