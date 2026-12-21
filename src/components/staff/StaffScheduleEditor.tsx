import * as React from "react";
import {
  CheckCircle2,
  Clock,
  Coffee,
  Copy,
  Loader2,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { broadcastSalonChange } from "@/hooks/useSalonRealtime";
import { cn, toArabicDigits } from "@/lib/utils";
import type {
  SalonSettings,
  StaffBreak,
  StaffScheduleDay,
} from "@/types/database";

const WEEK_DAYS: Array<{ dayOfWeek: number; label: string }> = [
  { dayOfWeek: 6, label: "السبت" },
  { dayOfWeek: 0, label: "الأحد" },
  { dayOfWeek: 1, label: "الإثنين" },
  { dayOfWeek: 2, label: "الثلاثاء" },
  { dayOfWeek: 3, label: "الأربعاء" },
  { dayOfWeek: 4, label: "الخميس" },
  { dayOfWeek: 5, label: "الجمعة" },
];

interface EditableDayRow {
  day_of_week: number;
  label: string;
  is_working: boolean;
  start_time: string;
  end_time: string;
  break_start_time: string;
  break_end_time: string;
}

interface StaffScheduleEditorProps {
  staffId: string;
  initialSchedules: StaffScheduleDay[];
  initialBreaks: StaffBreak[];
  settings: SalonSettings;
  today: string;
}

function buildInitialDays(
  initialSchedules: StaffScheduleDay[],
  settings: SalonSettings
): EditableDayRow[] {
  const byDay = new Map(initialSchedules.map((s) => [s.day_of_week, s]));
  return WEEK_DAYS.map(({ dayOfWeek, label }) => {
    const saved = byDay.get(dayOfWeek);
    return {
      day_of_week: dayOfWeek,
      label,
      is_working: saved ? saved.is_working : true,
      start_time: saved ? saved.start_time : settings.work_start_time.slice(0, 5),
      end_time: saved ? saved.end_time : settings.work_end_time.slice(0, 5),
      break_start_time: saved?.break_start_time ?? "",
      break_end_time: saved?.break_end_time ?? "",
    };
  });
}

export function StaffScheduleEditor({
  staffId,
  initialSchedules,
  initialBreaks,
  settings,
  today,
}: StaffScheduleEditorProps) {
  const [hasCustomSchedule, setHasCustomSchedule] = React.useState(
    initialSchedules.length > 0
  );
  const [days, setDays] = React.useState<EditableDayRow[]>(() =>
    buildInitialDays(initialSchedules, settings)
  );
  const [savingSchedule, setSavingSchedule] = React.useState(false);
  const [scheduleSuccess, setScheduleSuccess] = React.useState<string | null>(
    null
  );
  const [scheduleError, setScheduleError] = React.useState<string | null>(null);

  const [breaks, setBreaks] = React.useState<StaffBreak[]>(initialBreaks);
  const [breakDate, setBreakDate] = React.useState(today);
  const [breakStart, setBreakStart] = React.useState("13:00");
  const [breakEnd, setBreakEnd] = React.useState("14:00");
  const [breakNotes, setBreakNotes] = React.useState("");
  const [savingBreak, setSavingBreak] = React.useState(false);
  const [deletingBreakId, setDeletingBreakId] = React.useState<string | null>(
    null
  );
  const [breakError, setBreakError] = React.useState<string | null>(null);

  const updateDay = (dayOfWeek: number, patch: Partial<EditableDayRow>) => {
    setScheduleSuccess(null);
    setScheduleError(null);
    setDays((prev) =>
      prev.map((d) =>
        d.day_of_week === dayOfWeek ? { ...d, ...patch } : d
      )
    );
  };

  const handleApplyFirstWorkingToAll = () => {
    const source = days.find((d) => d.is_working) ?? days[0];
    if (!source) return;
    setScheduleSuccess(null);
    setScheduleError(null);
    setDays((prev) =>
      prev.map((d) =>
        d.is_working
          ? {
              ...d,
              start_time: source.start_time,
              end_time: source.end_time,
              break_start_time: source.break_start_time,
              break_end_time: source.break_end_time,
            }
          : d
      )
    );
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setScheduleSuccess(null);
    setScheduleError(null);
    setSavingSchedule(true);

    try {
      const payload = {
        days: days.map((d) => ({
          day_of_week: d.day_of_week,
          is_working: d.is_working,
          start_time: d.start_time,
          end_time: d.end_time,
          break_start_time: d.break_start_time || null,
          break_end_time: d.break_end_time || null,
        })),
      };

      const res = await fetch(`/api/staff/${staffId}/schedule`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setScheduleError(data.error ?? "تعذر حفظ جدول العمل.");
        return;
      }

      const savedSchedules = (data.schedules ?? []) as StaffScheduleDay[];
      setHasCustomSchedule(savedSchedules.length > 0);
      setDays(buildInitialDays(savedSchedules, settings));
      setScheduleSuccess("تم حفظ جدول العمل والاستراحات الأسبوعية بنجاح.");
      broadcastSalonChange("staff_schedules");
    } catch {
      setScheduleError("تعذر الاتصال بالخادم.");
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleAddBreak = async (e: React.FormEvent) => {
    e.preventDefault();
    setBreakError(null);
    setSavingBreak(true);

    try {
      const res = await fetch(`/api/staff/${staffId}/breaks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          break_date: breakDate,
          start_time: breakStart,
          end_time: breakEnd,
          notes: breakNotes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBreakError(data.error ?? "تعذر إضافة وقت الاستراحة.");
        return;
      }

      const created = data.staffBreak as StaffBreak;
      setBreaks((prev) =>
        [...prev, created].sort(
          (a, b) =>
            a.break_date.localeCompare(b.break_date) ||
            a.start_time.localeCompare(b.start_time)
        )
      );
      setBreakNotes("");
      broadcastSalonChange("staff_schedules");
    } catch {
      setBreakError("تعذر الاتصال بالخادم.");
    } finally {
      setSavingBreak(false);
    }
  };

  const handleDeleteBreak = async (breakId: string) => {
    setBreakError(null);
    setDeletingBreakId(breakId);
    try {
      const res = await fetch(`/api/staff-breaks/${breakId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setBreakError(data.error ?? "تعذر حذف وقت الاستراحة.");
        return;
      }
      setBreaks((prev) => prev.filter((b) => b.id !== breakId));
      broadcastSalonChange("staff_schedules");
    } catch {
      setBreakError("تعذر الاتصال بالخادم.");
    } finally {
      setDeletingBreakId(null);
    }
  };

  return (
    <div id="schedule" className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      {/* Weekly Working Schedule & Recurring Daily Break */}
      <Card className="lg:col-span-2">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="size-4 text-[var(--primary)]" />
              <span>جدول العمل الأسبوعي والاستراحة اليومية</span>
            </CardTitle>
            <p className="text-xs text-[var(--text-muted)]">
              {hasCustomSchedule
                ? "يتم منع الحجوزات تلقائياً خارج ساعات الدوام أو أثناء فترة الاستراحة."
                : "يعمل الموظف حالياً بساعات الصالون الافتراضية حتى يتم حفظ جدول مخصص."}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleApplyFirstWorkingToAll}
          >
            <Copy className="size-3.5" />
            <span>نسخ لأيام العمل</span>
          </Button>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSaveSchedule} className="space-y-4">
            <div className="space-y-2.5">
              {days.map((day) => (
                <div
                  key={day.day_of_week}
                  className={cn(
                    "flex flex-col gap-3 rounded-[10px] border p-3 transition-colors sm:flex-row sm:flex-wrap sm:items-center sm:justify-between",
                    day.is_working
                      ? "border-[var(--border)] bg-[var(--surface)]"
                      : "border-[var(--off-day)] bg-[var(--off-day-surface)]/70"
                  )}
                >
                  {/* Day & Working Switch */}
                  <div className="flex min-w-[140px] items-center justify-between gap-3 sm:justify-start">
                    <span className="w-16 text-sm font-semibold text-[var(--text-primary)]">
                      {day.label}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={day.is_working}
                      onClick={() =>
                        updateDay(day.day_of_week, {
                          is_working: !day.is_working,
                        })
                      }
                      className={cn(
                        "inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition-colors",
                        day.is_working
                          ? "border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success-ink)]"
                          : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)]"
                      )}
                    >
                      {day.is_working ? "يوم عمل" : "عطلة أسبوعية"}
                    </button>
                  </div>

                  {day.is_working ? (
                    <div className="flex flex-1 flex-wrap items-center gap-3">
                      {/* Shift Hours */}
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">
                          الدوام:
                        </span>
                        <Input
                          type="time"
                          aria-label={`بداية دوام ${day.label}`}
                          value={day.start_time}
                          onChange={(e) =>
                            updateDay(day.day_of_week, {
                              start_time: e.target.value,
                            })
                          }
                          className="min-h-9 h-9 w-[112px] px-2 text-xs tabular-nums"
                        />
                        <span className="text-xs text-[var(--text-muted)]">
                          –
                        </span>
                        <Input
                          type="time"
                          aria-label={`نهاية دوام ${day.label}`}
                          value={day.end_time}
                          onChange={(e) =>
                            updateDay(day.day_of_week, {
                              end_time: e.target.value,
                            })
                          }
                          className="min-h-9 h-9 w-[112px] px-2 text-xs tabular-nums"
                        />
                      </div>

                      {/* Daily Break */}
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                          <Coffee className="size-3 text-[var(--primary)]" />
                          <span>استراحة:</span>
                        </span>
                        <Input
                          type="time"
                          aria-label={`بداية استراحة ${day.label}`}
                          value={day.break_start_time}
                          onChange={(e) =>
                            updateDay(day.day_of_week, {
                              break_start_time: e.target.value,
                            })
                          }
                          className="min-h-9 h-9 w-[112px] px-2 text-xs tabular-nums"
                        />
                        <span className="text-xs text-[var(--text-muted)]">
                          –
                        </span>
                        <Input
                          type="time"
                          aria-label={`نهاية استراحة ${day.label}`}
                          value={day.break_end_time}
                          onChange={(e) =>
                            updateDay(day.day_of_week, {
                              break_end_time: e.target.value,
                            })
                          }
                          className="min-h-9 h-9 w-[112px] px-2 text-xs tabular-nums"
                        />
                        {(day.break_start_time || day.break_end_time) && (
                          <button
                            type="button"
                            title="إزالة الاستراحة"
                            aria-label={`إزالة استراحة ${day.label}`}
                            onClick={() =>
                              updateDay(day.day_of_week, {
                                break_start_time: "",
                                break_end_time: "",
                              })
                            }
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                          >
                            <X className="size-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">
                      غير متاح للحجوزات في هذا اليوم
                    </span>
                  )}
                </div>
              ))}
            </div>

            {scheduleSuccess && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="size-4 text-emerald-700" />
                <span>{scheduleSuccess}</span>
              </div>
            )}

            {scheduleError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-900"
              >
                {scheduleError}
              </div>
            )}

            <Button type="submit" disabled={savingSchedule}>
              {savingSchedule ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Save className="size-4" />
              )}
              <span>حفظ جدول العمل</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Date-Specific Break Times */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Coffee className="size-4 text-[var(--primary)]" />
            <span>أوقات الاستراحة الإضافية ({toArabicDigits(breaks.length)})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleAddBreak} className="space-y-3 rounded-[10px] border border-[var(--border)] bg-[var(--background)]/50 p-3">
            <div className="space-y-1">
              <Label htmlFor="break-date" className="text-xs">
                التاريخ *
              </Label>
              <Input
                id="break-date"
                type="date"
                required
                value={breakDate}
                onChange={(e) => setBreakDate(e.target.value)}
                className="min-h-9 h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="break-start" className="text-xs">
                  من *
                </Label>
                <Input
                  id="break-start"
                  type="time"
                  required
                  value={breakStart}
                  onChange={(e) => setBreakStart(e.target.value)}
                  className="min-h-9 h-9 text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="break-end" className="text-xs">
                  إلى *
                </Label>
                <Input
                  id="break-end"
                  type="time"
                  required
                  value={breakEnd}
                  onChange={(e) => setBreakEnd(e.target.value)}
                  className="min-h-9 h-9 text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="break-notes" className="text-xs">
                ملاحظة (اختياري)
              </Label>
              <Input
                id="break-notes"
                value={breakNotes}
                onChange={(e) => setBreakNotes(e.target.value)}
                placeholder="مثال: استراحة غداء"
                className="min-h-9 h-9 text-xs"
              />
            </div>

            {breakError && (
              <div
                role="alert"
                className="rounded-[8px] border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-900"
              >
                {breakError}
              </div>
            )}

            <Button type="submit" size="sm" className="w-full" disabled={savingBreak}>
              {savingBreak ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Plus className="size-3.5" />
              )}
              <span>إضافة وقت استراحة</span>
            </Button>
          </form>

          {breaks.length === 0 ? (
            <p className="text-center text-xs text-[var(--text-muted)]">
              لا توجد استراحات إضافية مسجلة.
            </p>
          ) : (
            <div className="space-y-2">
              {breaks.map((brk) => (
                <div
                  key={brk.id}
                  className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold tabular-nums text-[var(--text-primary)]">
                      <span className="bidi-ltr">
                        {toArabicDigits(brk.break_date)}
                      </span>
                      <Badge variant="neutral" className="tabular-nums">
                        <span className="bidi-ltr">
                          {toArabicDigits(brk.start_time)} -{" "}
                          {toArabicDigits(brk.end_time)}
                        </span>
                      </Badge>
                    </div>
                    {brk.notes && (
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        {brk.notes}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={deletingBreakId === brk.id}
                    onClick={() => handleDeleteBreak(brk.id)}
                    title="حذف الاستراحة"
                    aria-label="حذف الاستراحة"
                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-stone-500 transition-colors hover:bg-[var(--danger-soft)] hover:text-red-600 disabled:opacity-50"
                  >
                    {deletingBreakId === brk.id ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="size-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
