import * as React from "react";
import { Coffee } from "lucide-react";
import { getPastelCardStyles } from "@/lib/constants/colors";
import { cn, toArabicDigits } from "@/lib/utils";
import type {
  AppointmentStatus,
  AppointmentWithRelations,
  SalonSettings,
  Staff,
  StaffBreak,
  StaffOffDay,
  StaffScheduleDay,
} from "@/types/database";

interface DayStaffTimeGridProps {
  selectedDate: string;
  today: string;
  staff: Staff[];
  appointments: AppointmentWithRelations[];
  offDays: StaffOffDay[];
  staffSchedules: StaffScheduleDay[];
  staffBreaks: StaffBreak[];
  settings: SalonSettings;
  statusBadgeMap: Record<
    AppointmentStatus,
    { label: string; className: string }
  >;
  onSelectAppointment: (appt: AppointmentWithRelations) => void;
  onClickSlot: (staffId: string, time: string) => void;
  onClickOffDay: (offDayId: string) => void;
}

interface PositionedAppointment {
  appt: AppointmentWithRelations;
  startMins: number;
  endMins: number;
  colIndex: number;
  colCount: number;
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.slice(0, 5).split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function minutesToTime(totalMins: number): string {
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function getCurrentMinutesInTimezone(timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date());
    return timeToMinutes(parts);
  } catch {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }
}

function layoutOverlappingAppointments(
  items: AppointmentWithRelations[]
): PositionedAppointment[] {
  const sorted = [...items]
    .map((appt) => {
      const startMins = timeToMinutes(appt.start_time);
      const endMins = Math.max(startMins + 15, timeToMinutes(appt.end_time));
      return { appt, startMins, endMins };
    })
    .sort((a, b) => a.startMins - b.startMins || a.endMins - b.endMins);

  const positioned: PositionedAppointment[] = [];
  let group: Array<{
    appt: AppointmentWithRelations;
    startMins: number;
    endMins: number;
    colIndex: number;
  }> = [];
  let groupMaxEnd = -1;

  const flushGroup = () => {
    if (group.length === 0) return;
    const colCount =
      Math.max(...group.map((item) => item.colIndex)) + 1;
    for (const item of group) {
      positioned.push({ ...item, colCount });
    }
    group = [];
    groupMaxEnd = -1;
  };

  const colEnds: number[] = [];

  for (const item of sorted) {
    if (group.length > 0 && item.startMins >= groupMaxEnd) {
      flushGroup();
      colEnds.length = 0;
    }

    let placedCol = colEnds.findIndex((end) => end <= item.startMins);
    if (placedCol === -1) {
      placedCol = colEnds.length;
      colEnds.push(item.endMins);
    } else {
      colEnds[placedCol] = item.endMins;
    }

    group.push({ ...item, colIndex: placedCol });
    groupMaxEnd = Math.max(groupMaxEnd, item.endMins);
  }

  flushGroup();
  return positioned;
}

export function DayStaffTimeGrid({
  selectedDate,
  today,
  staff,
  appointments,
  offDays,
  staffSchedules,
  staffBreaks,
  settings,
  statusBadgeMap,
  onSelectAppointment,
  onClickSlot,
  onClickOffDay,
}: DayStaffTimeGridProps) {
  const [nowMinutes, setNowMinutes] = React.useState(() =>
    getCurrentMinutesInTimezone(settings.timezone)
  );

  React.useEffect(() => {
    const id = setInterval(() => {
      setNowMinutes(getCurrentMinutesInTimezone(settings.timezone));
    }, 60_000);
    return () => clearInterval(id);
  }, [settings.timezone]);

  const selectedDayOfWeek = React.useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }, [selectedDate]);

  const scheduleByStaffId = React.useMemo(() => {
    const map = new Map<string, StaffScheduleDay>();
    for (const sched of staffSchedules) {
      if (sched.day_of_week === selectedDayOfWeek) {
        map.set(sched.staff_id, sched);
      }
    }
    return map;
  }, [staffSchedules, selectedDayOfWeek]);

  const dayBreaks = React.useMemo(
    () => staffBreaks.filter((b) => b.break_date === selectedDate),
    [staffBreaks, selectedDate]
  );

  const dayAppointments = React.useMemo(
    () => appointments.filter((a) => a.appointment_date === selectedDate),
    [appointments, selectedDate]
  );

  const dayOffDays = React.useMemo(
    () =>
      offDays.filter(
        (o) => selectedDate >= o.start_date && selectedDate <= o.end_date
      ),
    [offDays, selectedDate]
  );

  const slotInterval = settings.slot_interval_minutes || 30;
  const slotHeightPx = slotInterval === 15 ? 38 : slotInterval === 30 ? 54 : 72;
  const pxPerMinute = slotHeightPx / slotInterval;

  const { gridStartMins, slots } = React.useMemo(() => {
    let start = timeToMinutes(settings.work_start_time);
    let end = timeToMinutes(settings.work_end_time);

    for (const sched of scheduleByStaffId.values()) {
      if (!sched.is_working) continue;
      const sStart = timeToMinutes(sched.start_time);
      const sEnd = timeToMinutes(sched.end_time);
      if (sStart < start) {
        start = Math.floor(sStart / slotInterval) * slotInterval;
      }
      if (sEnd > end) {
        end = Math.ceil(sEnd / slotInterval) * slotInterval;
      }
    }

    for (const appt of dayAppointments) {
      const aStart = timeToMinutes(appt.start_time);
      const aEnd = timeToMinutes(appt.end_time);
      if (aStart < start) {
        start = Math.floor(aStart / slotInterval) * slotInterval;
      }
      if (aEnd > end) {
        end = Math.ceil(aEnd / slotInterval) * slotInterval;
      }
    }

    if (end <= start) {
      end = start + 60;
    }

    const list: string[] = [];
    for (let m = start; m < end; m += slotInterval) {
      list.push(minutesToTime(m));
    }
    return { gridStartMins: start, slots: list };
  }, [
    settings.work_start_time,
    settings.work_end_time,
    slotInterval,
    scheduleByStaffId,
    dayAppointments,
  ]);

  const gridTotalHeight = slots.length * slotHeightPx;
  const showNowLine =
    selectedDate === today &&
    nowMinutes >= gridStartMins &&
    nowMinutes <= gridStartMins + slots.length * slotInterval;
  const nowTopPx = (nowMinutes - gridStartMins) * pxPerMinute;

  if (staff.length === 0) {
    return (
      <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-10 text-center text-xs text-[var(--text-muted)]">
        لا يوجد موظفون نشطون لعرضهم في جدول اليوم.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-[10px] border border-[var(--border)] bg-[var(--surface)]">
      <div className="min-w-max">
        {/* Staff Header Row */}
        <div className="flex border-b border-[var(--border)] bg-[var(--surface-secondary)]">
          <div className="flex w-[68px] shrink-0 items-center justify-center border-e border-[var(--border)] px-2 py-2.5 text-[11px] font-semibold text-[var(--text-muted)]">
            الوقت
          </div>
          {staff.map((member) => {
            const count = dayAppointments.filter(
              (a) => a.staff_id === member.id
            ).length;
            const isOff = dayOffDays.some((o) => o.staff_id === member.id);
            const sched = scheduleByStaffId.get(member.id);
            const isNotWorking = sched ? !sched.is_working : false;

            return (
              <div
                key={member.id}
                className={cn(
                  "flex min-w-[165px] flex-1 flex-col gap-0.5 border-e border-[var(--border)] px-3 py-2 last:border-e-0",
                  (isOff || isNotWorking) && "bg-[var(--off-day-surface)]/80"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="size-2.5 shrink-0 rounded-full border border-black/10"
                      style={{ backgroundColor: member.calendar_color }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {member.full_name}
                    </span>
                  </div>
                  {isOff ? (
                    <span className="shrink-0 rounded-[4px] border border-[var(--off-day)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                      إجازة
                    </span>
                  ) : isNotWorking ? (
                    <span className="shrink-0 rounded-[4px] border border-[var(--off-day)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                      خارج الدوام
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-[4px] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[var(--text-muted)]">
                      {toArabicDigits(count)}
                    </span>
                  )}
                </div>
                {sched && sched.is_working && (
                  <span className="text-[10px] tabular-nums text-[var(--text-muted)]">
                    <bdi dir="ltr">
                      {toArabicDigits(sched.start_time)} -{" "}
                      {toArabicDigits(sched.end_time)}
                    </bdi>
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* All-Day Off-Day Banner Row (shown when any visible staff is off) */}
        {dayOffDays.length > 0 && (
          <div className="flex border-b border-[var(--border)] bg-[var(--surface)]">
            <div className="flex w-[68px] shrink-0 items-center justify-center border-e border-[var(--border)] bg-[var(--surface-secondary)]/40 px-1.5 py-2 text-[10px] font-medium text-[var(--text-muted)]">
              يوم عطلة
            </div>
            {staff.map((member) => {
              const memberOffDays = dayOffDays.filter(
                (o) => o.staff_id === member.id
              );
              return (
                <div
                  key={member.id}
                  className="min-w-[165px] flex-1 space-y-1 border-e border-[var(--border)] p-1.5 last:border-e-0"
                >
                  {memberOffDays.map((off) => (
                    <button
                      key={off.id}
                      type="button"
                      onClick={() => onClickOffDay(off.id)}
                      className="flex w-full cursor-pointer flex-col rounded-[6px] border border-[var(--off-day)] border-s-[3px] border-s-[var(--text-secondary)] bg-[var(--off-day-surface)] px-2 py-1 text-start transition-opacity hover:opacity-90"
                    >
                      <span className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
                        إجازة • {member.full_name}
                      </span>
                      {off.notes && (
                        <span className="truncate text-[10px] text-[var(--text-muted)]">
                          {off.notes}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}

        {/* Time Slots & Staff Columns */}
        <div className="relative flex" style={{ height: gridTotalHeight }}>
          {/* Current-time indicator behind appointment cards */}
          {showNowLine && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 z-[1] border-t-2 border-[var(--primary)]"
              style={{ top: nowTopPx }}
            >
              <span className="absolute -top-[5px] start-[64px] size-2 rounded-full bg-[var(--primary)]" />
            </div>
          )}

          {/* Time Labels Column */}
          <div className="w-[68px] shrink-0 border-e border-[var(--border)] bg-[var(--surface)]">
            {slots.map((timeStr, idx) => (
              <div
                key={timeStr}
                className={cn(
                  "flex items-start justify-center border-b px-1.5 pt-1 text-[11px] font-medium tabular-nums text-[var(--text-muted)] last:border-b-0",
                  idx % 2 === 1
                    ? "border-[var(--border)]"
                    : "border-dashed border-[var(--border)]/70"
                )}
                style={{ height: slotHeightPx }}
              >
                <span className="bidi-ltr">{toArabicDigits(timeStr)}</span>
              </div>
            ))}
          </div>

          {/* Per-Staff Columns */}
          {staff.map((member) => {
            const memberAppointments = layoutOverlappingAppointments(
              dayAppointments.filter((a) => a.staff_id === member.id)
            );
            const isOff = dayOffDays.some((o) => o.staff_id === member.id);
            const sched = scheduleByStaffId.get(member.id);
            const isNotWorking = sched ? !sched.is_working : false;
            const shiftStartMins =
              sched && sched.is_working ? timeToMinutes(sched.start_time) : null;
            const shiftEndMins =
              sched && sched.is_working ? timeToMinutes(sched.end_time) : null;

            const breakBlocks: Array<{
              key: string;
              startTime: string;
              endTime: string;
              label: string;
            }> = [];
            if (
              sched &&
              sched.is_working &&
              sched.break_start_time &&
              sched.break_end_time
            ) {
              breakBlocks.push({
                key: `sched-brk-${member.id}`,
                startTime: sched.break_start_time,
                endTime: sched.break_end_time,
                label: "استراحة يومية",
              });
            }
            for (const b of dayBreaks) {
              if (b.staff_id === member.id) {
                breakBlocks.push({
                  key: `brk-${b.id}`,
                  startTime: b.start_time,
                  endTime: b.end_time,
                  label: b.notes || "وقت استراحة",
                });
              }
            }

            const palette = getPastelCardStyles(member.calendar_color);

            return (
              <div
                key={member.id}
                className={cn(
                  "relative min-w-[165px] flex-1 border-e border-[var(--border)] last:border-e-0",
                  (isOff || isNotWorking) && "bg-[var(--off-day-surface)]/45"
                )}
              >
                {/* Clickable Slot Lanes */}
                {slots.map((timeStr, idx) => {
                  const slotMins = timeToMinutes(timeStr);
                  const outsideShift =
                    isNotWorking ||
                    (shiftStartMins !== null && slotMins < shiftStartMins) ||
                    (shiftEndMins !== null && slotMins >= shiftEndMins);

                  return (
                    <button
                      key={timeStr}
                      type="button"
                      onClick={() => onClickSlot(member.id, timeStr)}
                      aria-label={`حجز موعد مع ${member.full_name} الساعة ${timeStr}`}
                      className={cn(
                        "block w-full cursor-pointer border-b text-start transition-colors duration-150 hover:bg-[rgba(241,229,212,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)] last:border-b-0",
                        outsideShift && "bg-[var(--surface-secondary)]/65",
                        idx % 2 === 1
                          ? "border-[var(--border)]"
                          : "border-dashed border-[var(--border)]/70"
                      )}
                      style={{ height: slotHeightPx }}
                    />
                  );
                })}

                {/* Recurring & Date-Specific Break Blocks */}
                {breakBlocks.map((brk) => {
                  const bStart = timeToMinutes(brk.startTime);
                  const bEnd = timeToMinutes(brk.endTime);
                  const topPx = (bStart - gridStartMins) * pxPerMinute + 1;
                  const heightPx = Math.max(
                    24,
                    (bEnd - bStart) * pxPerMinute - 2
                  );
                  return (
                    <div
                      key={brk.key}
                      className="pointer-events-none absolute inset-x-[3px] z-[1] flex flex-col justify-center overflow-hidden rounded-[6px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-secondary)]/90 px-2 py-1 text-start"
                      style={{ top: topPx, height: heightPx }}
                    >
                      <div className="flex items-center gap-1 text-[10px] font-semibold text-[var(--text-muted)]">
                        <Coffee className="size-3 shrink-0 text-[var(--primary)]" />
                        <span className="truncate">{brk.label}</span>
                      </div>
                      {heightPx >= 36 && (
                        <span className="text-[10px] tabular-nums text-[var(--text-muted)]">
                          <bdi dir="ltr">
                            {toArabicDigits(brk.startTime)} -{" "}
                            {toArabicDigits(brk.endTime)}
                          </bdi>
                        </span>
                      )}
                    </div>
                  );
                })}

                {/* Positioned Appointment Cards */}
                {memberAppointments.map(
                  ({ appt, startMins, endMins, colIndex, colCount }) => {
                    const topPx = (startMins - gridStartMins) * pxPerMinute + 1;
                    const heightPx = Math.max(
                      28,
                      (endMins - startMins) * pxPerMinute - 2
                    );
                    const widthPct = 100 / colCount;
                    const startPct = colIndex * widthPct;

                    const isCancelled = appt.status === "cancelled";
                    const firstService =
                      appt.services[0]?.service_name_snapshot ?? "خدمة";
                    const extraCount = Math.max(0, appt.services.length - 1);
                    const statusBadge = statusBadgeMap[appt.status];

                    return (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => onSelectAppointment(appt)}
                        className="absolute z-[2] flex cursor-pointer flex-col justify-start gap-0.5 overflow-hidden rounded-[7px] border px-2 py-1.5 text-start leading-snug text-[var(--text-primary)] transition-opacity duration-150 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                        style={{
                          top: topPx,
                          height: heightPx,
                          insetInlineStart: `calc(${startPct}% + 3px)`,
                          width: `calc(${widthPct}% - 6px)`,
                          backgroundColor: isCancelled
                            ? "#F3EFEA"
                            : palette.cardBg,
                          borderColor: isCancelled
                            ? "#D8CFC3"
                            : palette.cardBorder,
                          borderInlineStartWidth: "4px",
                          borderInlineStartColor: isCancelled
                            ? "#9E8E7E"
                            : palette.accentBar,
                        }}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="block min-w-0 truncate text-[10px] font-medium tabular-nums text-[var(--text-muted)]">
                            <bdi dir="ltr">
                              {toArabicDigits(appt.start_time)} -{" "}
                              {toArabicDigits(appt.end_time)}
                            </bdi>
                          </span>
                          {appt.status !== "scheduled" && (
                            <span
                              className={cn(
                                "shrink-0 rounded-[4px] px-1.5 py-0.5 text-[9px] font-medium",
                                statusBadge.className
                              )}
                            >
                              {statusBadge.label}
                            </span>
                          )}
                        </div>
                        <p className="w-full truncate text-[12px] font-semibold text-[var(--text-primary)]">
                          {appt.client?.full_name}
                        </p>
                        {heightPx >= 48 && (
                          <p className="w-full truncate text-[10.5px] text-[var(--text-muted)]">
                            {firstService}
                            {extraCount > 0
                              ? ` + ${toArabicDigits(extraCount)}`
                              : ""}
                          </p>
                        )}
                      </button>
                    );
                  }
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
