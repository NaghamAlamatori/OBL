import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, CalendarDays, CalendarOff, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HoldToConfirmButton } from "@/components/ui/HoldToConfirmButton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { broadcastSalonChange } from "@/hooks/useSalonRealtime";
import { toArabicDigits } from "@/lib/utils";
import type { Staff, StaffOffDay } from "@/types/database";

interface ConflictPreview {
  id: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  client_name: string;
}

interface OffDayFormProps {
  staff: Staff[];
  initialDate?: string;
  existingOffDay?: StaffOffDay | null;
  onCancel?: () => void;
  embedded?: boolean;
}

export function OffDayForm({
  staff,
  initialDate,
  existingOffDay,
  onCancel,
  embedded = false,
}: OffDayFormProps) {
  const navigate = useNavigate();
  const isEditing = Boolean(existingOffDay);

  const todayFallback = React.useMemo(
    () => new Date().toISOString().slice(0, 10),
    []
  );

  const [staffId, setStaffId] = React.useState(
    existingOffDay?.staff_id ?? ""
  );
  const [startDate, setStartDate] = React.useState(
    existingOffDay?.start_date ?? initialDate ?? todayFallback
  );
  const [endDate, setEndDate] = React.useState(
    existingOffDay?.end_date ?? initialDate ?? todayFallback
  );
  const [notes, setNotes] = React.useState(existingOffDay?.notes ?? "");

  const [conflicts, setConflicts] = React.useState<ConflictPreview[]>([]);
  const [checkingConflicts, setCheckingConflicts] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!staffId || !startDate || !endDate || endDate < startDate) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCheckingConflicts(true);
      try {
        const params = new URLSearchParams({
          checkStaffId: staffId,
          startDate,
          endDate,
        });
        const res = await fetch(`/api/off-days?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        setConflicts(data.conflicts ?? []);
      } catch {
        // Aborted or network error
      } finally {
        setCheckingConflicts(false);
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [staffId, startDate, endDate]);

  const effectiveConflicts =
    !staffId || !startDate || !endDate || endDate < startDate ? [] : conflicts;

  const handleStartDateChange = (val: string) => {
    setStartDate(val);
    if (!endDate || endDate < val) {
      setEndDate(val);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const url = isEditing
        ? `/api/off-days/${existingOffDay!.id}`
        : "/api/off-days";
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staff_id: staffId,
          start_date: startDate,
          end_date: endDate,
          notes: notes.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (Array.isArray(data.conflicts)) {
          setConflicts(data.conflicts);
        }
        setErrorMessage(data.error ?? "تعذر حفظ يوم العطلة.");
        return;
      }

      broadcastSalonChange("off_days");
      navigate("/");
    } catch {
      setErrorMessage("حدث خطأ أثناء الاتصال بالخادم.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!existingOffDay) return;
    setDeleting(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/off-days/${existingOffDay.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error ?? "تعذر حذف يوم العطلة.");
        setConfirmDeleteOpen(false);
        return;
      }
      broadcastSalonChange("off_days");
      navigate("/");
    } catch {
      setErrorMessage("حدث خطأ أثناء حذف يوم العطلة.");
    } finally {
      setDeleting(false);
    }
  };

  const activeOrSelectedStaff = staff.filter(
    (s) => s.is_active || s.id === existingOffDay?.staff_id
  );

  const formContent = (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="offday-start">تاريخ البداية *</Label>
          <div className="relative flex min-h-[42px] w-full items-center justify-between rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-sm tabular-nums text-[var(--text-primary)] focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary)]/25">
            <span className="bidi-ltr">{toArabicDigits(startDate)}</span>
            <CalendarDays className="size-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            <input
              id="offday-start"
              type="date"
              required
              value={startDate}
              onChange={(e) => handleStartDateChange(e.target.value)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="offday-end">تاريخ النهاية *</Label>
          <div className="relative flex min-h-[42px] w-full items-center justify-between rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-sm tabular-nums text-[var(--text-primary)] focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary)]/25">
            <span className="bidi-ltr">{toArabicDigits(endDate)}</span>
            <CalendarDays className="size-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            <input
              id="offday-end"
              type="date"
              required
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="offday-staff">اسم الموظف *</Label>
        <Select
          id="offday-staff"
          required
          value={staffId}
          onChange={(e) => setStaffId(e.target.value)}
        >
          <option value="">اختيار الموظف</option>
          {activeOrSelectedStaff.map((member) => (
            <option key={member.id} value={member.id}>
              {member.full_name}
              {!member.is_active ? " (غير نشط)" : ""}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="offday-notes">ملاحظات (اختياري)</Label>
        <Textarea
          id="offday-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="سبب الإجازة (اختياري)..."
        />
      </div>

      {checkingConflicts && (
        <div className="flex items-center gap-2 text-xs text-taupe-ink">
          <Loader2 className="size-3.5 animate-spin" />
          <span>جاري التحقق من المواعيد المتعارضة...</span>
        </div>
      )}

      {effectiveConflicts.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-700" />
            <div className="space-y-2">
              <p className="font-bold">
                تنبيه: توجد مواعيد مجدولة للموظف خلال فترة الإجازة ({toArabicDigits(effectiveConflicts.length)})
              </p>
              <p className="text-xs text-amber-900">
                لا يمكن حفظ يوم العطلة قبل تعديل أو إلغاء المواعيد التالية:
              </p>
              <ul className="space-y-1.5">
                {effectiveConflicts.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-3 py-2 text-xs"
                  >
                    <span>
                      <span className="font-bold">{c.client_name}</span> —{" "}
                      <span className="tabular-nums bidi-ltr">
                        {toArabicDigits(c.appointment_date)}
                      </span>{" "}
                      (
                      <span className="tabular-nums bidi-ltr">
                        {toArabicDigits(c.start_time)} - {toArabicDigits(c.end_time)}
                      </span>
                      )
                    </span>
                    <Link
                      to={`/appointments/${c.id}`}
                      className="font-bold text-bronze underline"
                    >
                      عرض / تعديل الموعد
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-900"
        >
          {errorMessage}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="submit"
            disabled={submitting || effectiveConflicts.length > 0}
            className="bg-taupe hover:bg-bronze"
          >
            {submitting && <Loader2 className="size-4 animate-spin" />}
            <span>{isEditing ? "تحديث يوم العطلة" : "حفظ يوم العطلة"}</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => (onCancel ? onCancel() : navigate("/"))}
          >
            إلغاء
          </Button>
        </div>

        {isEditing && (
          <Button
            type="button"
            variant="destructive"
            onClick={() => setConfirmDeleteOpen(true)}
          >
            <Trash2 className="size-4" />
            <span>حذف الإجازة</span>
          </Button>
        )}
      </div>

      <Dialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="تأكيد حذف يوم العطلة"
        description="تأكيد حذف هذا السجل؟ سيصبح الموظف متاحاً للحجز في هذه التواريخ."
      >
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirmDeleteOpen(false)}
          >
            تراجع
          </Button>
          <HoldToConfirmButton
            durationMs={5000}
            loading={deleting}
            onConfirm={handleDelete}
          />
        </div>
      </Dialog>
    </form>
  );

  if (embedded) return formContent;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <CalendarOff className="size-5 text-taupe-ink" />
          <span>{isEditing ? "تعديل يوم عطلة" : "إضافة يوم عطلة"}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>{formContent}</CardContent>
    </Card>
  );
}
