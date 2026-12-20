import * as React from "react";
import { StaffDirectory } from "@/components/staff/StaffDirectory";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type { Staff } from "@/types/database";

export function StaffPage() {
  const [staff, setStaff] = React.useState<Staff[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    fetch("/api/staff", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "تعذر تحميل الموظفين.");
        setStaff(json.staff ?? []);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "تعذر تحميل الموظفين.");
      });
    return () => controller.abort();
  }, []);

  if (error) return <PageError message={error} />;
  if (!staff) return <PageLoader message="جاري تحميل قائمة الموظفين..." />;

  return <StaffDirectory initialStaff={staff} />;
}
