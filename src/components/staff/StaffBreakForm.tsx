import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Coffee, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { broadcastSalonChange } from "@/hooks/useSalonRealtime";
import type { Staff } from "@/types/database";

interface StaffBreakFormProps {
  staff: Staff[];
  initialDate?: string;
  initialTime?: string;
  initialStaffId?: string;
  onCancel?: () => void;
}

function addOneHour(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "14:00";
  const total = Math.min(23 * 60 + 59, h * 60 + m + 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function StaffBreakForm({
  staff,
  initialDate,
  initialTime,
  initialStaffId,
  onCancel,
}: StaffBreakFormProps) {
  const navigate = useNavigate();

  const todayFallback = React.useMemo(
    () => new Date().toISOString().slice(0, 10),
    []
  );

  const defaultStart = initialTime ?? "13:00";
  const [staffId, setStaffId] = React.useState(initialStaffId ?? "");
  const [breakDate, setBreakDate] = React.useState(
    initialDate ?? todayFallback
  );
  const [startTime, setStartTime] = React.useState(defaultStart);
  const [endTime, setEndTime] = React.useState(addOneHour(defaultStart));
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const activeStaff = staff.filter((s) => s.is_active || s.id === staffId);

  const handleStartTimeChange = (nextStart: string) => {
    setStartTime(nextStart);
    if (!endTime || endTime <= nextStart) {
      setEndTime(addOneHour(nextStart));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!staffId) {
      setErrorMessage("يرجى اختيار الموظف.");
      return;
    }
    if (!breakDate || !startTime || !endTime) {
      setErrorMessage("يرجى تحديد التاريخ ووقت البداية والنهاية.");
      return;
    }
    if (endTime <= startTime) {
      setErrorMessage("وقت نهاية الاستراحة يجب أن يكون بعد وقت البداية.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/staff/${staffId}/breaks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          break_date: breakDate,
          start_time: startTime,
          end_time: endTime,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error ?? "تعذر حفظ وقت الاستراحة.");
        return;
      }

      broadcastSalonChange("staff_schedules");
      navigate("/");
    } catch {
      setErrorMessage("حدث خطأ أثناء الاتصال بالخادم.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="break-form-date">التاريخ *</Label>
          <Input
            id="break-form-date"
            type="date"
            required
            value={breakDate}
            onChange={(e) => setBreakDate(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="break-form-start">من الساعة *</Label>
          <Input
            id="break-form-start"
            type="time"
            required
            value={startTime}
            onChange={(e) => handleStartTimeChange(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="break-form-end">إلى الساعة *</Label>
          <Input
            id="break-form-end"
            type="time"
            required
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="break-form-staff">اسم الموظف *</Label>
        <Select
          id="break-form-staff"
          required
          value={staffId}
          onChange={(e) => setStaffId(e.target.value)}
        >
          <option value="">اختيار الموظف</option>
          {activeStaff.map((member) => (
            <option key={member.id} value={member.id}>
              {member.full_name}
              {!member.is_active ? " (غير نشط)" : ""}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="break-form-notes">ملاحظات (اختياري)</Label>
        <Textarea
          id="break-form-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="سبب الاستراحة (اختياري)..."
        />
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-900"
        >
          {errorMessage}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Button type="submit" disabled={submitting}>
          {submitting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Coffee className="size-4" />
          )}
          <span>حفظ وقت الاستراحة</span>
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => (onCancel ? onCancel() : navigate("/"))}
        >
          إلغاء
        </Button>
      </div>
    </form>
  );
}
