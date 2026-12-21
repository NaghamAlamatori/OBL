import * as React from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  CalendarOff,
  Mail,
  Phone,
  UserCheck,
  UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CurrencyText } from "@/components/ui/CurrencyText";
import { StaffScheduleEditor } from "@/components/staff/StaffScheduleEditor";
import { broadcastSalonChange } from "@/hooks/useSalonRealtime";
import { formatNumber, toArabicDigits } from "@/lib/utils";
import type {
  AppointmentStatus,
  AppointmentWithRelations,
  SalonSettings,
  Staff,
  StaffBreak,
  StaffOffDay,
  StaffScheduleDay,
} from "@/types/database";

const STATUS_META: Record<
  AppointmentStatus,
  { label: string; variant: "default" | "success" | "destructive" | "gold" }
> = {
  scheduled: { label: "مجدول", variant: "default" },
  completed: { label: "مكتمل", variant: "success" },
  cancelled: { label: "ملغي", variant: "destructive" },
  no_show: { label: "عدم حضور", variant: "gold" },
};

interface StaffProfileViewProps {
  initialStaff: Staff;
  stats: {
    totalAppointments: number;
    completedAppointments: number;
    cancelledAppointments: number;
    noShowAppointments: number;
    totalRevenue: number;
  };
  appointments: AppointmentWithRelations[];
  offDays: StaffOffDay[];
  initialSchedules: StaffScheduleDay[];
  initialBreaks: StaffBreak[];
  settings: SalonSettings;
  today: string;
}

export function StaffProfileView({
  initialStaff,
  stats,
  appointments,
  offDays,
  initialSchedules,
  initialBreaks,
  settings,
  today,
}: StaffProfileViewProps) {
  const [staffMember, setStaffMember] = React.useState<Staff>(initialStaff);
  const [toggling, setToggling] = React.useState(false);

  const upcomingAppointments = appointments.filter(
    (a) => a.status === "scheduled" && a.appointment_date >= today
  );

  const handleToggleActive = async () => {
    setToggling(true);
    try {
      const res = await fetch(`/api/staff/${staffMember.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !staffMember.is_active }),
      });
      const data = await res.json();
      if (res.ok) {
        setStaffMember(data.staff);
        broadcastSalonChange("staff");
      }
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link
            to="/staff"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--bronze)]"
          >
            <ArrowRight className="size-3.5" />
            <span>العودة إلى الموظفين</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="size-3.5 rounded-full border border-black/10"
              style={{ backgroundColor: staffMember.calendar_color }}
            />
            <h1 className="text-[22px] font-semibold text-[var(--text-primary)] sm:text-[26px]">
              {staffMember.full_name}
            </h1>
            <Badge variant={staffMember.is_active ? "success" : "neutral"}>
              {staffMember.is_active ? "نشط" : "غير نشط"}
            </Badge>
          </div>
        </div>

        <Button
          type="button"
          variant="secondary"
          disabled={toggling}
          onClick={handleToggleActive}
        >
          {staffMember.is_active ? (
            <>
              <UserX className="size-4 text-taupe-ink" />
              <span>إيقاف الموظف</span>
            </>
          ) : (
            <>
              <UserCheck className="size-4 text-emerald-700" />
              <span>تفعيل الموظف</span>
            </>
          )}
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Card>
          <CardHeader className="p-4 pb-1">
            <CardTitle className="text-xs font-medium text-taupe-ink">
              إجمالي المواعيد
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="font-brand text-2xl font-bold tabular-nums text-espresso">
              {formatNumber(stats.totalAppointments)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="p-4 pb-1">
            <CardTitle className="text-xs font-medium text-taupe-ink">
              المواعيد المكتملة
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="font-brand text-2xl font-bold tabular-nums text-emerald-800">
              {formatNumber(stats.completedAppointments)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="p-4 pb-1">
            <CardTitle className="text-xs font-medium text-taupe-ink">
              المواعيد القادمة
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="font-brand text-2xl font-bold tabular-nums text-espresso">
              {formatNumber(upcomingAppointments.length)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="p-4 pb-1">
            <CardTitle className="text-xs font-medium text-taupe-ink">
              إجمالي الإيرادات
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="text-xl font-bold text-bronze sm:text-2xl">
              <CurrencyText
                amount={stats.totalRevenue}
                symbol={settings.currency_symbol}
              />
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Working Schedule & Break Times */}
      <StaffScheduleEditor
        staffId={staffMember.id}
        initialSchedules={initialSchedules}
        initialBreaks={initialBreaks}
        settings={settings}
        today={today}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Personal Info & Off Days */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">البيانات الشخصية</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-taupe-ink">رقم الهاتف</span>
                <span className="inline-flex items-center gap-1.5 font-brand tabular-nums bidi-ltr">
                  <Phone className="size-3.5 text-gold" aria-hidden="true" />
                  {staffMember.mobile_number
                    ? toArabicDigits(staffMember.mobile_number)
                    : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-taupe-ink">البريد</span>
                <span className="inline-flex items-center gap-1.5 text-xs bidi-ltr">
                  <Mail className="size-3.5 text-taupe-ink" aria-hidden="true" />
                  {staffMember.email ?? "—"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-taupe-ink">تاريخ الانضمام</span>
                <span className="font-brand tabular-nums bidi-ltr">
                  {staffMember.date_of_joining
                    ? toArabicDigits(staffMember.date_of_joining)
                    : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-taupe-ink">تاريخ الميلاد</span>
                <span className="font-brand tabular-nums bidi-ltr">
                  {staffMember.date_of_birth
                    ? toArabicDigits(staffMember.date_of_birth)
                    : "—"}
                </span>
              </div>
              {staffMember.notes && (
                <p className="rounded-xl bg-ivory-soft p-3 text-xs text-espresso">
                  {staffMember.notes}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarOff className="size-4 text-taupe-ink" />
                <span>سجل الإجازات ({formatNumber(offDays.length)})</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {offDays.length === 0 ? (
                <p className="text-xs text-taupe-ink">لا توجد إجازات مسجلة.</p>
              ) : (
                offDays.map((off) => (
                  <Link
                    key={off.id}
                    to={`/off-days/${off.id}/edit`}
                    className="block rounded-xl border border-border bg-ivory/60 p-3 text-xs hover:bg-ivory-soft"
                  >
                    <p className="font-brand font-bold tabular-nums text-espresso bidi-ltr">
                      {toArabicDigits(off.start_date)} →{" "}
                      {toArabicDigits(off.end_date)}
                    </p>
                    {off.notes && (
                      <p className="mt-1 text-taupe-ink">{off.notes}</p>
                    )}
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* Appointment History */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarDays className="size-4 text-gold" />
              <span>سجل المواعيد ({formatNumber(appointments.length)})</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {appointments.length === 0 ? (
              <p className="rounded-xl bg-ivory-soft p-6 text-center text-xs text-taupe-ink">
                لا توجد مواعيد مسجلة لهذا الموظف.
              </p>
            ) : (
              appointments.map((appt) => {
                const meta = STATUS_META[appt.status];
                return (
                  <Link
                    key={appt.id}
                    to={`/appointments/${appt.id}`}
                    className="flex flex-col gap-2 rounded-xl border border-border bg-white p-4 transition-colors hover:bg-ivory-soft/50 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 font-brand text-xs font-bold tabular-nums">
                        <span className="bidi-ltr">
                          {toArabicDigits(appt.appointment_date)}
                        </span>
                        <span className="text-taupe-ink">•</span>
                        <span className="bidi-ltr text-taupe-ink">
                          {toArabicDigits(appt.start_time)} -{" "}
                          {toArabicDigits(appt.end_time)}
                        </span>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </div>
                      <p className="text-sm font-bold text-espresso">
                        {appt.client?.full_name}
                      </p>
                      <p className="text-xs text-taupe-ink">
                        {appt.services
                          .map((s) => s.service_name_snapshot)
                          .join(" + ")}
                      </p>
                    </div>
                    <p className="text-sm font-bold text-bronze">
                      <CurrencyText
                        amount={appt.final_price}
                        symbol={settings.currency_symbol}
                      />
                    </p>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
