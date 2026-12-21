import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import FullCalendar, {
  type CalendarRef,
  type DateClickInfo,
  type DatesSetInfo,
  type EventClickInfo,
  type EventDisplayInfo,
  type EventInput,
} from "@fullcalendar/react";
import classicTheme from "@fullcalendar/react/themes/classic";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import listPlugin from "@fullcalendar/react/list";
import arSaLocale from "@fullcalendar/react/locales/ar-sa";
import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/classic/theme.css";
import "@fullcalendar/react/themes/classic/palette.css";
import {
  Cake,
  CalendarDays,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { HoldToConfirmButton } from "@/components/ui/HoldToConfirmButton";
import { Input } from "@/components/ui/input";
import { useShellContext } from "@/components/layout/ShellContext";
import { useAuth } from "@/contexts/AuthContext";
import { useSalonRealtime } from "@/hooks/useSalonRealtime";
import { DayStaffTimeGrid } from "@/components/calendar/DayStaffTimeGrid";
import { CurrencyText } from "@/components/ui/CurrencyText";
import { getPastelCardStyles } from "@/lib/constants/colors";
import { cn, formatNumber, toArabicDigits } from "@/lib/utils";
import type {
  AppointmentStatus,
  AppointmentWithRelations,
  CalendarViewType,
  SalonSettings,
  Staff,
  StaffBreak,
  StaffOffDay,
  StaffScheduleDay,
} from "@/types/database";

interface DashboardStats {
  todayAppointmentsCount: number;
  newClientsThisWeek: number;
  expectedTodayRevenue: number;
  staffOffTodayCount: number;
}

interface BirthdayItem {
  id: string;
  full_name: string;
  kind: "client" | "staff";
}

interface SalonCalendarDashboardProps {
  initialAppointments: AppointmentWithRelations[];
  initialOffDays: StaffOffDay[];
  initialStaff: Staff[];
  initialStaffSchedules?: StaffScheduleDay[];
  initialStaffBreaks?: StaffBreak[];
  initialSettings: SalonSettings;
  initialStats: DashboardStats | null;
  initialToday: string;
  initialBirthdaysToday?: BirthdayItem[];
}

type ExtendedCalendarView = CalendarViewType | "listWeek";

function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function formatArabicShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(dt);
}

const STATUS_BADGE_MAP: Record<
  AppointmentStatus,
  { label: string; className: string }
> = {
  scheduled: {
    label: "مجدول",
    className: "bg-[var(--primary-soft)] text-[var(--bronze)]",
  },
  completed: {
    label: "مكتمل",
    className: "bg-[var(--success-soft)] text-[var(--success-ink)]",
  },
  cancelled: {
    label: "ملغي",
    className: "bg-[var(--danger-soft)] text-[var(--danger-ink)] line-through",
  },
  no_show: {
    label: "عدم حضور",
    className: "bg-[var(--warning-soft)] text-[var(--warning-ink)]",
  },
};

export function SalonCalendarDashboard({
  initialAppointments,
  initialOffDays,
  initialStaff,
  initialStaffSchedules = [],
  initialStaffBreaks = [],
  initialSettings,
  initialStats,
  initialToday,
  initialBirthdaysToday = [],
}: SalonCalendarDashboardProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const calendarRef = React.useRef<CalendarRef | null>(null);
  const birthdayInputRef = React.useRef<HTMLInputElement | null>(null);
  const { setStaffLegend } = useShellContext();

  const [appointments, setAppointments] =
    React.useState<AppointmentWithRelations[]>(initialAppointments);
  const [offDays, setOffDays] = React.useState<StaffOffDay[]>(initialOffDays);
  const [staff, setStaff] = React.useState<Staff[]>(initialStaff);
  const [staffSchedules, setStaffSchedules] = React.useState<StaffScheduleDay[]>(
    initialStaffSchedules
  );
  const [staffBreaks, setStaffBreaks] =
    React.useState<StaffBreak[]>(initialStaffBreaks);
  const [settings, setSettings] = React.useState<SalonSettings>(initialSettings);
  const [stats, setStats] = React.useState<DashboardStats | null>(initialStats);
  const [today, setToday] = React.useState<string>(initialToday);
  const [birthdayDate, setBirthdayDate] = React.useState<string>(initialToday);
  const [birthdaysToday, setBirthdaysToday] = React.useState<BirthdayItem[]>(
    initialBirthdaysToday
  );

  const [selectedStaffId, setSelectedStaffId] = React.useState<string>("all");
  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = React.useState<string>("");

  const [isMobile, setIsMobile] = React.useState<boolean>(false);
  const [activeView, setActiveView] = React.useState<ExtendedCalendarView>(
    initialSettings.default_calendar_view
  );
  const [selectedDate, setSelectedDate] = React.useState<string>(initialToday);
  const [calendarTitle, setCalendarTitle] = React.useState<string>("");
  const [loading, setLoading] = React.useState<boolean>(false);
  const [viewingAppointment, setViewingAppointment] =
    React.useState<AppointmentWithRelations | null>(null);
  const [updatingStatus, setUpdatingStatus] =
    React.useState<AppointmentStatus | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);
  const [deletingAppt, setDeletingAppt] = React.useState(false);

  // Sync active staff legend to AppShell sidebar
  React.useEffect(() => {
    setStaffLegend(
      staff.map((s) => ({
        id: s.id,
        full_name: s.full_name,
        calendar_color: s.calendar_color,
        is_active: s.is_active,
      }))
    );
  }, [staff, setStaffLegend]);

  // Detect mobile viewport (< 768px) and switch initial view appropriately
  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const apply = (matches: boolean) => {
      setIsMobile(matches);
      if (matches) {
        setActiveView((prev) =>
          prev === "timeGridWeek" ? "timeGridDay" : prev
        );
      }
    };
    apply(mq.matches);
    const handler = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // Debounce search input
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchCalendarData = React.useCallback(async (targetBirthdayDate?: string) => {
    setLoading(true);
    try {
      const bDate = targetBirthdayDate ?? birthdayDate;
      const params = new URLSearchParams();
      if (bDate) params.set("birthdayDate", bDate);
      const res = await fetch(`/api/calendar?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setAppointments(data.appointments ?? []);
      setOffDays(data.offDays ?? []);
      setStaff(data.staff ?? []);
      if (Array.isArray(data.staffSchedules)) {
        setStaffSchedules(data.staffSchedules);
      }
      if (Array.isArray(data.staffBreaks)) {
        setStaffBreaks(data.staffBreaks);
      }
      if (data.settings) {
        setSettings((prev) => {
          if (prev.default_calendar_view !== data.settings.default_calendar_view) {
            setActiveView(data.settings.default_calendar_view);
          }
          return data.settings;
        });
      }
      if (data.stats !== undefined) setStats(data.stats);
      if (data.today) setToday(data.today);
      if (Array.isArray(data.birthdaysToday)) {
        setBirthdaysToday(data.birthdaysToday);
      }
    } finally {
      setLoading(false);
    }
  }, [birthdayDate]);

  useSalonRealtime(() => {
    void fetchCalendarData();
  });

  const filteredAppointments = React.useMemo(() => {
    const q = debouncedSearch.toLowerCase();
    return appointments.filter((appt) => {
      if (selectedStaffId !== "all" && appt.staff_id !== selectedStaffId) {
        return false;
      }
      if (!q) return true;
      const clientName = appt.client?.full_name?.toLowerCase() ?? "";
      const clientMobile = appt.client?.mobile_number?.toLowerCase() ?? "";
      const staffName = appt.staff?.full_name?.toLowerCase() ?? "";
      const serviceNames = appt.services
        .map((s) => s.service_name_snapshot.toLowerCase())
        .join(" ");
      return (
        clientName.includes(q) ||
        clientMobile.includes(q) ||
        staffName.includes(q) ||
        serviceNames.includes(q)
      );
    });
  }, [appointments, selectedStaffId, debouncedSearch]);

  const filteredOffDays = React.useMemo(() => {
    const q = debouncedSearch.toLowerCase();
    return offDays.filter((off) => {
      if (selectedStaffId !== "all" && off.staff_id !== selectedStaffId) {
        return false;
      }
      if (!q) return true;
      const staffName = off.staff?.full_name?.toLowerCase() ?? "";
      return staffName.includes(q) || (off.notes?.toLowerCase().includes(q) ?? false);
    });
  }, [offDays, selectedStaffId, debouncedSearch]);

  const filteredStaffBreaks = React.useMemo(() => {
    const q = debouncedSearch.toLowerCase();
    return staffBreaks.filter((brk) => {
      if (selectedStaffId !== "all" && brk.staff_id !== selectedStaffId) {
        return false;
      }
      if (!q) return true;
      const staffName = brk.staff?.full_name?.toLowerCase() ?? "";
      return staffName.includes(q) || (brk.notes?.toLowerCase().includes(q) ?? false);
    });
  }, [staffBreaks, selectedStaffId, debouncedSearch]);

  const visibleDayStaff = React.useMemo(() => {
    if (selectedStaffId !== "all") {
      return staff.filter((s) => s.id === selectedStaffId);
    }
    const dayApptStaffIds = new Set(
      filteredAppointments
        .filter((a) => a.appointment_date === selectedDate)
        .map((a) => a.staff_id)
    );
    const dayOffStaffIds = new Set(
      filteredOffDays
        .filter(
          (o) => selectedDate >= o.start_date && selectedDate <= o.end_date
        )
        .map((o) => o.staff_id)
    );
    return staff.filter(
      (s) => s.is_active || dayApptStaffIds.has(s.id) || dayOffStaffIds.has(s.id)
    );
  }, [staff, selectedStaffId, filteredAppointments, filteredOffDays, selectedDate]);

  // Sync FullCalendar view when activeView changes
  React.useEffect(() => {
    const api = calendarRef.current?.getApi();
    if (!api) return;
    if (api.view.type !== activeView) {
      api.changeView(activeView);
    }
  }, [activeView]);

  const events: EventInput[] = React.useMemo(() => {
    const apptEvents: EventInput[] = filteredAppointments.map((appt) => {
      const palette = getPastelCardStyles(appt.staff?.calendar_color);
      const isCancelled = appt.status === "cancelled";
      const cardBg = isCancelled ? "#F3EFEA" : palette.cardBg;
      const cardBorder = isCancelled ? "#D8CFC3" : palette.cardBorder;
      const accentBar = isCancelled ? "#9E8E7E" : palette.accentBar;
      return {
        id: `appt:${appt.id}`,
        title: appt.client?.full_name ?? "عميل",
        start: `${appt.appointment_date}T${appt.start_time}:00`,
        end: `${appt.appointment_date}T${appt.end_time}:00`,
        color: cardBg,
        backgroundColor: cardBg,
        borderColor: cardBorder,
        textColor: "#34291F",
        classNames: ["oliver-fc-event"],
        extendedProps: {
          kind: "appointment",
          appointment: appt,
          cardBg,
          cardBorder,
          accentBar,
        },
      };
    });

    const offDayEvents: EventInput[] = filteredOffDays.map((off) => ({
      id: `offday:${off.id}`,
      title: `إجازة • ${off.staff?.full_name ?? "موظف"}`,
      start: off.start_date,
      end: addDaysToIsoDate(off.end_date, 1),
      allDay: true,
      color: "#EFE9E0",
      backgroundColor: "#EFE9E0",
      borderColor: "#D4C8B9",
      textColor: "#34291F",
      classNames: ["oliver-fc-event"],
      extendedProps: {
        kind: "offday",
        offDay: off,
        cardBg: "#EFE9E0",
        cardBorder: "#D4C8B9",
        accentBar: "#827568",
      },
    }));

    const breakEvents: EventInput[] = filteredStaffBreaks.map((brk) => ({
      id: `break:${brk.id}`,
      title: `استراحة • ${brk.staff?.full_name ?? "موظف"}`,
      start: `${brk.break_date}T${brk.start_time}:00`,
      end: `${brk.break_date}T${brk.end_time}:00`,
      color: "#F3EFEA",
      backgroundColor: "#F3EFEA",
      borderColor: "#D4C8B9",
      textColor: "#6B5E52",
      classNames: ["oliver-fc-event"],
      extendedProps: {
        kind: "break",
        staffBreak: brk,
        cardBg: "#F3EFEA",
        cardBorder: "#D4C8B9",
        accentBar: "#A77A43",
      },
    }));

    return [...offDayEvents, ...breakEvents, ...apptEvents];
  }, [filteredAppointments, filteredOffDays, filteredStaffBreaks]);

  const handleDateClick = (info: DateClickInfo) => {
    const dateStr = info.dateStr.slice(0, 10);
    const hasTime = info.dateStr.includes("T") && !info.allDay;
    const timeStr = hasTime
      ? info.dateStr.slice(11, 16)
      : settings.work_start_time.slice(0, 5);
    navigate(`/appointments/new?date=${dateStr}&time=${timeStr}`);
  };

  const handleEventClick = (info: EventClickInfo) => {
    const props = info.event.extendedProps as {
      kind?: string;
      appointment?: AppointmentWithRelations;
      offDay?: StaffOffDay;
      staffBreak?: StaffBreak;
    };
    if (props.kind === "appointment" && props.appointment) {
      setConfirmDeleteOpen(false);
      setViewingAppointment(props.appointment);
    } else if (props.kind === "offday" && props.offDay) {
      navigate(`/off-days/${props.offDay.id}/edit`);
    } else if (props.kind === "break" && props.staffBreak && isAdmin) {
      navigate(`/staff/${props.staffBreak.staff_id}#schedule`);
    }
  };

  const handleDatesSet = (arg: DatesSetInfo) => {
    setCalendarTitle(arg.view.title);
  };

  const handleNav = (action: "prev" | "next" | "today") => {
    const api = calendarRef.current?.getApi();
    const formatFcDate = (dt: Date) =>
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;

    if (action === "prev") {
      if (api) {
        api.prev();
        setSelectedDate(formatFcDate(api.getDate()));
      } else {
        setSelectedDate((d) =>
          addDaysToIsoDate(d, activeView === "timeGridDay" ? -1 : -7)
        );
      }
    } else if (action === "next") {
      if (api) {
        api.next();
        setSelectedDate(formatFcDate(api.getDate()));
      } else {
        setSelectedDate((d) =>
          addDaysToIsoDate(d, activeView === "timeGridDay" ? 1 : 7)
        );
      }
    } else {
      api?.today();
      setSelectedDate(today);
    }
  };

  const handleJumpToDate = (dateValue: string) => {
    if (!dateValue) return;
    setSelectedDate(dateValue);
    calendarRef.current?.getApi().gotoDate(dateValue);
  };

  const renderEventContent = (arg: EventDisplayInfo) => {
    const props = arg.event.extendedProps as {
      kind?: string;
      appointment?: AppointmentWithRelations;
      offDay?: StaffOffDay;
      staffBreak?: StaffBreak;
    };

    if (props.kind === "break" && props.staffBreak) {
      const brk = props.staffBreak;
      return (
        <div className="flex h-full w-full flex-col gap-0.5 px-2.5 py-1.5 text-start leading-snug text-[var(--text-primary)]">
          <span className="truncate text-[11px] font-semibold text-[var(--text-muted)]">
            استراحة • {brk.staff?.full_name ?? "موظف"}
          </span>
          <span className="truncate text-[10px] tabular-nums text-[var(--text-muted)]">
            <bdi dir="ltr">
              {toArabicDigits(brk.start_time)} - {toArabicDigits(brk.end_time)}
            </bdi>
            {brk.notes ? ` • ${brk.notes}` : ""}
          </span>
        </div>
      );
    }

    if (props.kind === "offday" && props.offDay) {
      return (
        <div className="flex h-full w-full flex-col gap-0.5 px-2.5 py-1.5 text-start leading-snug text-[var(--text-primary)]">
          <span className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
            إجازة • {props.offDay.staff?.full_name ?? "موظف"}
          </span>
          <span className="truncate text-[10px] tabular-nums text-[var(--text-muted)]">
            يوم عطلة ({toArabicDigits(props.offDay.start_date)}
            {props.offDay.end_date !== props.offDay.start_date
              ? ` ← ${toArabicDigits(props.offDay.end_date)}`
              : ""}
            )
          </span>
        </div>
      );
    }

    if (props.kind === "appointment" && props.appointment) {
      const appt = props.appointment;
      const firstService = appt.services[0]?.service_name_snapshot ?? "خدمة";
      const extraCount = Math.max(0, appt.services.length - 1);
      const statusBadge = STATUS_BADGE_MAP[appt.status];

      return (
        <div className="flex h-full w-full flex-col justify-start gap-0.5 overflow-hidden px-2.5 py-2 text-start leading-snug text-[var(--text-primary)]">
          <div className="flex items-center justify-between gap-1">
            <span className="block min-w-0 truncate text-[10px] font-medium tabular-nums text-[var(--text-muted)]">
              <bdi dir="ltr">
                {toArabicDigits(appt.start_time)} - {toArabicDigits(appt.end_time)}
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
          <p className="truncate text-[12px] font-semibold text-[var(--text-primary)]">
            {appt.client?.full_name}
          </p>
          <p className="truncate pb-0.5 text-[10.5px] text-[var(--text-muted)]">
            {firstService}
            {extraCount > 0 ? ` + ${toArabicDigits(extraCount)}` : ""} •{" "}
            {appt.staff?.full_name}
          </p>
        </div>
      );
    }

    return null;
  };

  // Mobile card timeline items for selectedDate (day view) or 7-day range (week agenda)
  const mobileDayDates = React.useMemo(() => {
    if (activeView === "timeGridDay") {
      return [selectedDate];
    }
    return Array.from({ length: 7 }, (_, i) =>
      addDaysToIsoDate(selectedDate, i)
    );
  }, [activeView, selectedDate]);

  const todayFormattedHeader = React.useMemo(() => {
    const [y, m, d] = today.split("-").map(Number);
    return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(new Date(y, m - 1, d));
  }, [today]);

  return (
    <div className="space-y-4">
      {/* Page Header (§6) */}
      <header className="flex flex-col gap-3 border-b border-[var(--border)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-0.5">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] sm:text-[26px]">
            لوحة المواعيد
          </h1>
          <p className="text-[13px] tabular-nums text-[var(--text-muted)]">
            اليوم • {todayFormattedHeader}
          </p>
        </div>
      </header>

      {/* Compact Statistics Strip (§7) — Admin only */}
      {isAdmin && stats && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => {
              setActiveView("timeGridDay");
              handleJumpToDate(today);
            }}
            className="cursor-pointer rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-start shadow-[var(--shadow-card)] transition-colors duration-150 hover:border-[var(--primary)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                مواعيد اليوم
              </span>
              <CalendarDays
                className="size-4 shrink-0 text-[var(--primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <p className="mt-1.5 text-[22px] font-semibold leading-none tabular-nums text-[var(--text-primary)]">
              {formatNumber(stats.todayAppointmentsCount)}
            </p>
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              الجدول اليومي
            </p>
          </button>

          <Link
            to="/clients"
            className="block rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)] transition-colors duration-150 hover:border-[var(--primary)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                عملاء جدد
              </span>
              <Users
                className="size-4 shrink-0 text-[var(--primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <p className="mt-1.5 text-[22px] font-semibold leading-none tabular-nums text-[var(--text-primary)]">
              {formatNumber(stats.newClientsThisWeek)}
            </p>
            <span className="mt-1.5 inline-block text-[11px] font-medium text-[var(--bronze)]">
              هذا الأسبوع
            </span>
          </Link>

          <Link
            to="/reports"
            className="block rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)] transition-colors duration-150 hover:border-[var(--primary)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                الإيرادات المتوقعة
              </span>
              <Coins
                className="size-4 shrink-0 text-[var(--primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <p className="mt-1.5 text-[20px] font-semibold leading-none tabular-nums text-[var(--text-primary)] sm:text-[22px]">
              <CurrencyText
                amount={stats.expectedTodayRevenue}
                symbol={settings.currency_symbol}
              />
            </p>
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              مواعيد اليوم بعد الخصم
            </p>
          </Link>

          <Link
            to="/staff"
            className="block rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)] transition-colors duration-150 hover:border-[var(--primary)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                الموظفون بإجازة
              </span>
              <CalendarOff
                className="size-4 shrink-0 text-[var(--primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <p className="mt-1.5 text-[22px] font-semibold leading-none tabular-nums text-[var(--text-primary)]">
              {formatNumber(stats.staffOffTodayCount)}
            </p>
            <span className="mt-1.5 inline-block text-[11px] font-medium text-[var(--bronze)]">
              اليوم
            </span>
          </Link>
        </div>
      )}

      {/* Birthdays Card (Clients & Staff) — Admin only */}
      {isAdmin && (
        <div
          className={cn(
            "rounded-[10px] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]",
            birthdaysToday.length === 0 ? "px-3.5 py-2" : "px-4 py-3"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cake
                className="size-4 shrink-0 text-[var(--primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <h2 className="text-xs font-semibold text-[var(--text-primary)]">
                {birthdayDate === today ? "أعياد ميلاد اليوم" : "أعياد الميلاد"}
              </h2>
              <Badge variant="default" className="tabular-nums">
                {formatNumber(birthdaysToday.length)}
              </Badge>
              {birthdaysToday.length === 0 && (
                <span className="text-[11px] text-[var(--text-muted)]">
                  — لا توجد أعياد ميلاد
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const input = birthdayInputRef.current;
                  if (!input) return;
                  if (typeof input.showPicker === "function") {
                    input.showPicker();
                  } else {
                    input.click();
                  }
                }}
                className="relative inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-medium tabular-nums text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              >
                <CalendarDays className="size-3 text-[var(--primary)]" aria-hidden="true" />
                <span className="bidi-ltr">{toArabicDigits(birthdayDate)}</span>
                <input
                  ref={birthdayInputRef}
                  type="date"
                  value={birthdayDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (!next) return;
                    setBirthdayDate(next);
                    void fetchCalendarData(next);
                  }}
                  aria-label="اختيار تاريخ أعياد الميلاد"
                  className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
                />
              </button>
            </div>
          </div>

          {birthdaysToday.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {birthdaysToday.map((item) => (
                <Link
                  key={`${item.kind}-${item.id}`}
                  to={
                    item.kind === "client"
                      ? `/clients/${item.id}`
                      : `/staff/${item.id}`
                  }
                  className="inline-flex items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--background)]/60 px-3 py-1.5 text-xs transition-colors duration-150 hover:bg-[var(--primary-soft)]"
                >
                  <span className="font-medium text-[var(--text-primary)]">
                    {item.full_name}
                  </span>
                  <span className="rounded-[4px] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                    {item.kind === "client" ? "عميل" : "موظف"}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Calendar Workspace (§8) */}
      <Card className="overflow-hidden">
        <div className="space-y-3 border-b border-[var(--border)] bg-[var(--surface)] p-4">
          {/* Toolbar Row 1: Group A (Navigation & Date) + Group B (View Switcher) */}
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            {/* Group A: Previous, Title, Next, Today, Date Selector */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex h-10 items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] p-0.5">
                <button
                  type="button"
                  onClick={() => handleNav("prev")}
                  className="flex size-9 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                  aria-label="الفترة السابقة"
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </button>
                <span className="min-w-[110px] px-2.5 text-center text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                  {(isMobile && activeView !== "dayGridMonth") ||
                  activeView === "timeGridDay"
                    ? formatArabicShortDate(selectedDate)
                    : calendarTitle || formatArabicShortDate(selectedDate)}
                </span>
                <button
                  type="button"
                  onClick={() => handleNav("next")}
                  className="flex size-9 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                  aria-label="الفترة التالية"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => handleNav("today")}
                className="h-10 cursor-pointer rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-secondary)]/70 px-3.5 text-xs font-semibold text-[var(--bronze)] transition-colors duration-150 hover:bg-[var(--primary-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              >
                اليوم
              </button>

              <div className="relative inline-flex h-10 items-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-medium tabular-nums text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-secondary)] focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary)]/25">
                <CalendarDays
                  className="size-3.5 shrink-0 text-[var(--primary)]"
                  aria-hidden="true"
                />
                <span className="bidi-ltr">{toArabicDigits(selectedDate)}</span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => handleJumpToDate(e.target.value)}
                  aria-label="الانتقال إلى تاريخ محدد"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </div>
            </div>

            {/* Group B: Day / Week / Month / Agenda Segmented Control */}
            <div className="inline-flex h-10 w-fit flex-wrap items-center rounded-[8px] border border-[var(--border)] bg-[var(--surface-secondary)] p-0.5">
              {(
                [
                  { id: "timeGridWeek", label: "أسبوع" },
                  { id: "timeGridDay", label: "يوم" },
                  { id: "dayGridMonth", label: "شهر" },
                  { id: "listWeek", label: "أجندة" },
                ] as const
              ).map((view) => (
                <button
                  key={view.id}
                  type="button"
                  aria-pressed={activeView === view.id}
                  onClick={() => setActiveView(view.id)}
                  className={cn(
                    "h-full cursor-pointer rounded-[6px] px-3.5 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
                    activeView === view.id
                      ? "bg-[var(--surface)] font-semibold text-[var(--bronze)] shadow-xs"
                      : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {view.label}
                </button>
              ))}
            </div>
          </div>

          {/* Toolbar Row 2: Group C (Staff Filters & Search) */}
          <div className="flex flex-col gap-2.5 border-t border-[var(--border)]/70 pt-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={selectedStaffId === "all"}
                onClick={() => setSelectedStaffId("all")}
                className={cn(
                  "min-h-9 cursor-pointer rounded-[6px] border px-3 py-1.5 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
                  selectedStaffId === "all"
                    ? "border-[var(--primary-hover)] bg-[var(--primary-soft)] font-semibold text-[var(--bronze)]"
                    : "border-[var(--border)] bg-[var(--surface)] font-normal text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                جميع الموظفين
              </button>

              {staff
                .filter((s) => s.is_active)
                .map((member) => {
                  const isSelected = selectedStaffId === member.id;
                  return (
                    <button
                      key={member.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() =>
                        setSelectedStaffId(isSelected ? "all" : member.id)
                      }
                      className={cn(
                        "inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-[6px] border px-3 py-1.5 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
                        isSelected
                          ? "border-[var(--primary)] bg-[var(--primary-soft)] font-semibold text-[var(--bronze)]"
                          : "border-[var(--border)] bg-[var(--surface)] font-normal text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                      )}
                    >
                      <span
                        className="size-2.5 shrink-0 rounded-full border border-black/10"
                        style={{ backgroundColor: member.calendar_color }}
                        aria-hidden="true"
                      />
                      <span>{member.full_name}</span>
                    </button>
                  );
                })}

              <span className="inline-flex min-h-9 items-center gap-2 rounded-[6px] border border-[var(--off-day)] bg-[var(--off-day-surface)] px-3 py-1.5 text-xs font-normal text-[var(--text-muted)]">
                <span className="size-2.5 shrink-0 rounded-full bg-[var(--text-secondary)]" />
                <span>يوم عطلة</span>
              </span>
            </div>

            <div className="relative w-full lg:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 start-3 size-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث عن عميل أو موعد..."
                className="min-h-9 h-9 rounded-[8px] ps-9 pe-8 text-xs"
                aria-label="بحث في المواعيد"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute top-1/2 end-2 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                  aria-label="مسح البحث"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Calendar Body */}
        <div className="p-3 sm:p-4">
          {loading && (
            <div className="mb-2 text-xs font-medium text-[var(--text-muted)]">
              جاري تحديث التقويم...
            </div>
          )}

          {/* Mobile Card Experience (< 768px) for Day / Week / Agenda */}
          {isMobile && activeView !== "dayGridMonth" ? (
            <div className="space-y-4">
              {mobileDayDates.map((dateStr) => {
                const dayAppointments = filteredAppointments.filter(
                  (a) => a.appointment_date === dateStr
                );
                const dayOffDays = filteredOffDays.filter(
                  (o) => dateStr >= o.start_date && dateStr <= o.end_date
                );

                return (
                  <div
                    key={dateStr}
                    className="rounded-[10px] border border-[var(--border)] bg-[var(--background)]/45 p-3.5"
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          {formatArabicShortDate(dateStr)}
                        </h3>
                        <p className="text-[11px] tabular-nums text-[var(--text-muted)] bidi-ltr">
                          {toArabicDigits(dateStr)}
                        </p>
                      </div>
                      <Link
                        to={`/appointments/new?date=${dateStr}&time=${settings.work_start_time.slice(0, 5)}`}
                        className="inline-flex min-h-10 items-center gap-1 rounded-[8px] bg-[var(--primary-hover)] px-3 py-1.5 text-xs font-medium text-white"
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                        <span>إضافة</span>
                      </Link>
                    </div>

                    {activeView === "timeGridDay" && visibleDayStaff.length > 0 && (
                      <div className="mb-3 flex flex-wrap items-center gap-1.5 border-b border-[var(--border)]/70 pb-2.5">
                        {visibleDayStaff.map((member) => {
                          const staffCount = dayAppointments.filter(
                            (a) => a.staff_id === member.id
                          ).length;
                          const staffOff = dayOffDays.some(
                            (o) => o.staff_id === member.id
                          );
                          return (
                            <span
                              key={member.id}
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-1 text-[11px] font-medium",
                                staffOff
                                  ? "border-[var(--off-day)] bg-[var(--off-day-surface)] text-[var(--text-muted)]"
                                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)]"
                              )}
                            >
                              <span
                                className="size-2 shrink-0 rounded-full border border-black/10"
                                style={{ backgroundColor: member.calendar_color }}
                                aria-hidden="true"
                              />
                              <span>{member.full_name}</span>
                              <span className="text-[10px] tabular-nums text-[var(--text-muted)]">
                                ({staffOff ? "إجازة" : toArabicDigits(staffCount)})
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {dayOffDays.length > 0 && (
                      <div className="mb-2.5 space-y-2">
                        {dayOffDays.map((off) => (
                          <Link
                            key={off.id}
                            to={`/off-days/${off.id}/edit`}
                            className="flex items-center justify-between rounded-[7px] border border-[var(--off-day)] border-s-[3px] border-s-[var(--text-secondary)] bg-[var(--off-day-surface)] px-3 py-2 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-[var(--text-primary)]">
                                إجازة • {off.staff?.full_name}
                              </p>
                              <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
                                يوم عطلة ({toArabicDigits(off.start_date)} ←{" "}
                                {toArabicDigits(off.end_date)})
                              </p>
                            </div>
                            <Badge variant="neutral">يوم عطلة</Badge>
                          </Link>
                        ))}
                      </div>
                    )}

                    {dayAppointments.length === 0 ? (
                      <p className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                        لا توجد مواعيد في هذا اليوم
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {dayAppointments.map((appt) => {
                          const palette = getPastelCardStyles(
                            appt.staff?.calendar_color
                          );
                          const isCancelled = appt.status === "cancelled";
                          const firstService =
                            appt.services[0]?.service_name_snapshot ?? "خدمة";
                          const extra = Math.max(0, appt.services.length - 1);
                          const statusBadge = STATUS_BADGE_MAP[appt.status];

                          return (
                            <button
                              key={appt.id}
                              type="button"
                              onClick={() => {
                                setConfirmDeleteOpen(false);
                                setViewingAppointment(appt);
                              }}
                              className="block w-full cursor-pointer rounded-[7px] border p-3 text-start transition-opacity duration-150 hover:opacity-95"
                              style={{
                                backgroundColor: isCancelled
                                  ? "#F3EFEA"
                                  : palette.cardBg,
                                borderColor: isCancelled
                                  ? "#D8CFC3"
                                  : palette.cardBorder,
                                borderInlineStartWidth: "3px",
                                borderInlineStartColor: isCancelled
                                  ? "#9E8E7E"
                                  : palette.accentBar,
                              }}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2 text-xs">
                                    <span className="inline-flex items-center gap-1 font-medium tabular-nums text-[var(--text-muted)] bidi-ltr">
                                      <Clock className="size-3" aria-hidden="true" />
                                      {toArabicDigits(appt.start_time)} -{" "}
                                      {toArabicDigits(appt.end_time)}
                                    </span>
                                    <span className="text-[var(--text-secondary)]">•</span>
                                    <span className="font-medium text-[var(--text-primary)]">
                                      {appt.staff?.full_name}
                                    </span>
                                  </div>
                                  <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                                    {appt.client?.full_name}
                                  </p>
                                  <p className="text-xs text-[var(--text-muted)]">
                                    {firstService}
                                    {extra > 0
                                      ? ` + ${toArabicDigits(extra)} خدمات`
                                      : ""}
                                  </p>
                                </div>
                                <span
                                  className={cn(
                                    "rounded-[4px] px-2 py-0.5 text-[10px] font-medium",
                                    statusBadge.className
                                  )}
                                >
                                  {statusBadge.label}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : activeView === "timeGridDay" ? (
            /* Per-Staff Column Day View (Desktop & Tablet) */
            <DayStaffTimeGrid
              selectedDate={selectedDate}
              today={today}
              staff={visibleDayStaff}
              appointments={filteredAppointments}
              offDays={filteredOffDays}
              staffSchedules={staffSchedules}
              staffBreaks={filteredStaffBreaks}
              settings={settings}
              statusBadgeMap={STATUS_BADGE_MAP}
              onSelectAppointment={(appt) => {
                setConfirmDeleteOpen(false);
                setViewingAppointment(appt);
              }}
              onClickSlot={(memberId, timeStr) =>
                navigate(
                  `/appointments/new?date=${selectedDate}&time=${timeStr}&staffId=${encodeURIComponent(memberId)}`
                )
              }
              onClickOffDay={(offDayId) =>
                navigate(`/off-days/${offDayId}/edit`)
              }
            />
          ) : (
            /* FullCalendar Standard (Desktop, Tablet, and Mobile Month View) */
            <div className="oliver-fc">
              <FullCalendar
                ref={calendarRef}
                plugins={[
                  classicTheme,
                  dayGridPlugin,
                  timeGridPlugin,
                  interactionPlugin,
                  listPlugin,
                ]}
                initialView={activeView}
                initialDate={selectedDate}
                locale={{ ...arSaLocale, code: "ar-u-nu-latn" }}
                direction="rtl"
                headerToolbar={false}
                events={events}
                eventContent={renderEventContent}
                eventDidMount={(info) => {
                  const bg = info.event.extendedProps?.cardBg as
                    | string
                    | undefined;
                  const border = info.event.extendedProps?.cardBorder as
                    | string
                    | undefined;
                  const accentBar = info.event.extendedProps?.accentBar as
                    | string
                    | undefined;
                  if (bg) {
                    info.el.style.setProperty("--fc-event-color", bg);
                    info.el.style.backgroundColor = bg;
                  }
                  if (border) {
                    info.el.style.borderColor = border;
                  }
                  if (accentBar) {
                    info.el.style.borderInlineStartWidth = "4px";
                    info.el.style.borderInlineStartColor = accentBar;
                  }
                  info.el.style.borderRadius = "7px";
                }}
                slotEventOverlap={false}
                dateClick={handleDateClick}
                eventClick={handleEventClick}
                datesSet={handleDatesSet}
                slotMinTime={`${settings.work_start_time}:00`}
                slotMaxTime={`${settings.work_end_time}:00`}
                slotDuration={`00:${String(settings.slot_interval_minutes).padStart(2, "0")}:00`}
                slotHeaderFormat={{
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                }}
                allDayText="يوم عطلة"
                noEventsText="لا توجد مواعيد في هذه الفترة"
                height="auto"
                expandRows
                nowIndicator
                dayMaxEvents={3}
                selectable={false}
              />
            </div>
          )}
        </div>
      </Card>

      {/* Quick Appointment Details Pop-up */}
      <Dialog
        open={Boolean(viewingAppointment)}
        onOpenChange={(open) => {
          if (!open) {
            setViewingAppointment(null);
            setConfirmDeleteOpen(false);
          }
        }}
        title="تفاصيل الموعد"
      >
        {viewingAppointment && (
          <div className="space-y-4 text-sm">
            {/* Date, Time (LTR) & Status Badge */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
              <div className="flex items-center gap-2 tabular-nums">
                <span>{toArabicDigits(viewingAppointment.appointment_date)}</span>
                <span>•</span>
                <span dir="ltr" className="inline-block">
                  {toArabicDigits(viewingAppointment.start_time)} -{" "}
                  {toArabicDigits(viewingAppointment.end_time)}
                </span>
              </div>
              <span
                className={cn(
                  "rounded-[6px] px-2.5 py-0.5 text-xs font-medium",
                  STATUS_BADGE_MAP[viewingAppointment.status].className
                )}
              >
                {STATUS_BADGE_MAP[viewingAppointment.status].label}
              </span>
            </div>

            {/* Client Card: stacked bold name + muted LTR phone */}
            <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-secondary)]/50 p-3">
              <p className="text-[11px] text-[var(--text-muted)]">العميل</p>
              <Link
                to={`/clients/${viewingAppointment.client_id}`}
                className="mt-0.5 block text-sm font-semibold text-[var(--bronze)] hover:underline"
              >
                {viewingAppointment.client?.full_name}
              </Link>
              {viewingAppointment.client?.mobile_number && (
                <p
                  dir="ltr"
                  className="mt-0.5 block w-fit text-xs tabular-nums text-[var(--text-muted)]"
                >
                  {toArabicDigits(viewingAppointment.client.mobile_number)}
                </p>
              )}
            </div>

            {/* Staff & Final Price 2-column grid */}
            <div className="grid grid-cols-2 gap-4 border-y border-stone-200 py-3">
              <div className="space-y-0.5">
                <p className="text-[11px] text-[var(--text-muted)]">الموظف</p>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {viewingAppointment.staff?.full_name}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] text-[var(--text-muted)]">السعر النهائي</p>
                <p className="flex items-baseline gap-1 text-sm font-semibold tabular-nums text-[var(--bronze)]">
                  <CurrencyText
                    amount={viewingAppointment.final_price}
                    symbol={settings.currency_symbol}
                  />
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--text-muted)]">الخدمات</p>
              <div className="flex flex-wrap gap-1.5">
                {viewingAppointment.services.map((s) => (
                  <Badge key={s.id} variant="default">
                    {s.service_name_snapshot}
                  </Badge>
                ))}
              </div>
            </div>

            {viewingAppointment.notes && (
              <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-secondary)]/40 p-2.5 text-xs text-[var(--text-primary)]">
                <span className="font-medium text-[var(--text-muted)]">ملاحظات: </span>
                {viewingAppointment.notes}
              </div>
            )}

            {isAdmin && (
              <div className="space-y-3 border-t border-[var(--border)] pt-3">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    تغيير الحالة
                  </p>
                  <div className="grid grid-cols-4 gap-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface-secondary)] p-1">
                    {(
                      [
                        { status: "scheduled", label: "مجدول" },
                        { status: "completed", label: "مكتمل" },
                        { status: "no_show", label: "عدم حضور" },
                        { status: "cancelled", label: "إلغاء" },
                      ] as const
                    ).map((item) => {
                      const active = viewingAppointment.status === item.status;
                      return (
                        <button
                          key={item.status}
                          type="button"
                          disabled={updatingStatus !== null || active}
                          onClick={async () => {
                            setUpdatingStatus(item.status);
                            try {
                              const res = await fetch(
                                `/api/appointments/${viewingAppointment.id}`,
                                {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ status: item.status }),
                                }
                              );
                              const data = await res.json();
                              if (res.ok && data.appointment) {
                                setViewingAppointment(data.appointment);
                                void fetchCalendarData();
                              }
                            } finally {
                              setUpdatingStatus(null);
                            }
                          }}
                          className={cn(
                            "min-h-8 cursor-pointer rounded-[6px] px-2 py-1 text-xs transition-colors duration-150 disabled:cursor-default",
                            active
                              ? "bg-[var(--surface)] font-semibold text-[var(--bronze)] shadow-xs"
                              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          )}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {confirmDeleteOpen ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-[var(--danger)]/35 bg-[var(--danger-soft)] p-3">
                    <HoldToConfirmButton
                      durationMs={5000}
                      loading={deletingAppt}
                      onConfirm={async () => {
                        setDeletingAppt(true);
                        try {
                          const res = await fetch(
                            `/api/appointments/${viewingAppointment.id}`,
                            { method: "DELETE" }
                          );
                          if (res.ok) {
                            setViewingAppointment(null);
                            setConfirmDeleteOpen(false);
                            void fetchCalendarData();
                          }
                        } finally {
                          setDeletingAppt(false);
                        }
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setConfirmDeleteOpen(false)}
                    >
                      إلغاء
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Link
                      to={`/appointments/${viewingAppointment.id}/edit`}
                      className="inline-flex min-h-9 items-center rounded-[8px] bg-[var(--primary-hover)] px-4 py-1.5 text-xs font-medium text-white transition-colors duration-150 hover:bg-[var(--bronze)]"
                    >
                      تعديل الموعد
                    </Link>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(true)}
                      className="inline-flex min-h-9 cursor-pointer items-center rounded-[8px] px-3 py-1.5 text-xs font-medium text-red-700 transition-colors duration-150 hover:bg-red-50"
                    >
                      حذف الموعد
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}
