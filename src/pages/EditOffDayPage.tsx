import * as React from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { OffDayForm } from "@/components/off-days/OffDayForm";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type { Staff, StaffOffDay } from "@/types/database";

export function EditOffDayPage() {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = React.useState<{
    offDay: StaffOffDay;
    staff: Staff[];
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    Promise.all([
      fetch(`/api/off-days/${id}`, {
        cache: "no-store",
        signal: controller.signal,
      }).then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "سجل الإجازة غير موجود.");
        return json;
      }),
      fetch("/api/staff", { cache: "no-store", signal: controller.signal }).then(
        (r) => r.json()
      ),
    ])
      .then(([offRes, staffRes]) => {
        setState({
          offDay: offRes.offDay,
          staff: staffRes.staff ?? [],
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "تعذر تحميل يوم العطلة.");
      });
    return () => controller.abort();
  }, [id]);

  if (error) return <PageError message={error} />;
  if (!state) return <PageLoader message="جاري تحميل سجل الإجازة..." />;

  return (
    <div>
      <PageHeader
        title="تعديل يوم عطلة"
        subtitle={`إجازة ${state.offDay.staff?.full_name ?? ""}`}
      />
      <div className="max-w-2xl">
        <OffDayForm staff={state.staff} existingOffDay={state.offDay} />
      </div>
    </div>
  );
}
