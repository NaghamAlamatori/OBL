import * as React from "react";
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  Loader2,
  Scissors,
  Users,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/layout/PageHeader";
import { CurrencyText } from "@/components/ui/CurrencyText";
import { cn, formatNumber, toArabicDigits } from "@/lib/utils";
import type { ReportsSummary } from "@/lib/db/repositories/reports";
import type { SalonSettings, Staff } from "@/types/database";

type PresetRange = "today" | "week" | "month" | "custom";

function computePresetDates(todayIso: string, preset: Exclude<PresetRange, "custom">) {
  const [y, m, d] = todayIso.split("-").map(Number);
  if (preset === "today") {
    return { from: todayIso, to: todayIso };
  }
  if (preset === "week") {
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dayOfWeek = dt.getUTCDay();
    const start = new Date(Date.UTC(y, m - 1, d - dayOfWeek));
    const end = new Date(Date.UTC(y, m - 1, d - dayOfWeek + 6));
    return {
      from: start.toISOString().slice(0, 10),
      to: end.toISOString().slice(0, 10),
    };
  }
  const monthStart = `${y}-${String(m).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monthEnd = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { from: monthStart, to: monthEnd };
}

interface ReportsDashboardProps {
  initialSummary: ReportsSummary;
  staff: Staff[];
  settings: SalonSettings;
  today: string;
  initialFrom: string;
  initialTo: string;
}

export function ReportsDashboard({
  initialSummary,
  staff,
  settings,
  today,
  initialFrom,
  initialTo,
}: ReportsDashboardProps) {
  const [preset, setPreset] = React.useState<PresetRange>("month");
  const [fromDate, setFromDate] = React.useState(initialFrom);
  const [toDate, setToDate] = React.useState(initialTo);
  const [staffId, setStaffId] = React.useState("");
  const [summary, setSummary] = React.useState<ReportsSummary>(initialSummary);
  const [loading, setLoading] = React.useState(false);

  const fetchReport = React.useCallback(
    async (from: string, to: string, staffFilter: string) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ from, to });
        if (staffFilter) params.set("staffId", staffFilter);
        const res = await fetch(`/api/reports?${params.toString()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = await res.json();
          setSummary(data.summary);
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const handlePresetClick = (nextPreset: Exclude<PresetRange, "custom">) => {
    setPreset(nextPreset);
    const range = computePresetDates(today, nextPreset);
    setFromDate(range.from);
    setToDate(range.to);
    void fetchReport(range.from, range.to, staffId);
  };

  const handleCustomDatesChange = (nextFrom: string, nextTo: string) => {
    setPreset("custom");
    setFromDate(nextFrom);
    setToDate(nextTo);
    if (nextFrom && nextTo && nextTo >= nextFrom) {
      void fetchReport(nextFrom, nextTo, staffId);
    }
  };

  const handleStaffChange = (nextStaffId: string) => {
    setStaffId(nextStaffId);
    void fetchReport(fromDate, toDate, nextStaffId);
  };

  const exportParams = new URLSearchParams({
    from: fromDate,
    to: toDate,
    ...(staffId ? { staffId } : {}),
  }).toString();

  return (
    <div className="space-y-6">
      <PageHeader
        title="التقارير والإحصائيات"
        subtitle="تحليل الإيرادات (من المواعيد المكتملة فقط) وأداء الموظفين والخدمات"
        actions={
          <>
            <a
              href={`/api/reports/export?${exportParams}&format=csv`}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-secondary)] sm:text-sm"
            >
              <Download className="size-4 text-[var(--primary)]" />
              <span>تصدير CSV</span>
            </a>
            <a
              href={`/api/reports/export?${exportParams}&format=excel`}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-secondary)] sm:text-sm"
            >
              <FileSpreadsheet className="size-4 text-[var(--primary)]" />
              <span>تصدير Excel</span>
            </a>
          </>
        }
      />

      {/* Filter Card */}
      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface-secondary)] p-0.5">
            {(
              [
                { id: "today", label: "اليوم" },
                { id: "week", label: "هذا الأسبوع" },
                { id: "month", label: "هذا الشهر" },
                { id: "custom", label: "فترة مخصصة" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === "custom") {
                    setPreset("custom");
                  } else {
                    handlePresetClick(item.id);
                  }
                }}
                className={cn(
                  "min-h-9 rounded-[6px] px-3.5 py-1.5 text-xs transition-colors duration-150 cursor-pointer",
                  preset === item.id
                    ? "bg-[var(--surface)] font-semibold text-[var(--bronze)] shadow-xs"
                    : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                )}
              >
                {item.label}
              </button>
            ))}

            {loading && (
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] ms-2 px-2">
                <Loader2 className="size-3.5 motion-safe:animate-spin text-[var(--primary)]" />
                <span>جاري التحديث...</span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="report-from">من تاريخ</Label>
              <div className="relative flex min-h-[42px] w-full items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-sm tabular-nums text-[var(--text-primary)] focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary)]/25">
                <span className="bidi-ltr">{toArabicDigits(fromDate)}</span>
                <input
                  id="report-from"
                  type="date"
                  value={fromDate}
                  onChange={(e) =>
                    handleCustomDatesChange(e.target.value, toDate)
                  }
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-to">إلى تاريخ</Label>
              <div className="relative flex min-h-[42px] w-full items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-sm tabular-nums text-[var(--text-primary)] focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary)]/25">
                <span className="bidi-ltr">{toArabicDigits(toDate)}</span>
                <input
                  id="report-to"
                  type="date"
                  min={fromDate}
                  value={toDate}
                  onChange={(e) =>
                    handleCustomDatesChange(fromDate, e.target.value)
                  }
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-staff">تصفية حسب الموظف</Label>
              <Select
                id="report-staff"
                value={staffId}
                onChange={(e) => handleStaffChange(e.target.value)}
                className="px-3"
              >
                <option value="">جميع الموظفين</option>
                {staff.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                    {!m.is_active ? " (غير نشط)" : ""}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            إجمالي المواعيد
          </p>
          <p className="mt-1.5 text-[22px] font-semibold leading-none tabular-nums text-[var(--text-primary)]">
            {formatNumber(summary.totalAppointments)}
          </p>
        </div>

        <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            المكتملة
          </p>
          <p className="mt-1.5 text-[22px] font-semibold leading-none tabular-nums text-[var(--success-ink)]">
            {formatNumber(summary.completedAppointments)}
          </p>
        </div>

        <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            الملغاة / عدم الحضور
          </p>
          <p className="mt-1.5 text-[22px] font-semibold leading-none tabular-nums text-[var(--danger-ink)]">
            {formatNumber(summary.cancelledAppointments)} /{" "}
            {formatNumber(summary.noShowAppointments)}
          </p>
        </div>

        <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            الإيرادات المحققة
          </p>
          <p className="mt-1.5 text-[19px] font-semibold leading-none text-[var(--bronze)] sm:text-[21px]">
            <CurrencyText
              amount={summary.totalRevenue}
              symbol={settings.currency_symbol}
            />
          </p>
        </div>

        <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            إجمالي الخصومات
          </p>
          <p className="mt-1.5 text-[19px] font-semibold leading-none text-[var(--text-primary)] sm:text-[21px]">
            <CurrencyText
              amount={summary.totalDiscounts}
              symbol={settings.currency_symbol}
            />
          </p>
        </div>

        <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            عملاء جدد
          </p>
          <p className="mt-1.5 text-[22px] font-semibold leading-none tabular-nums text-[var(--text-primary)]">
            {formatNumber(summary.newClientsCount)}
          </p>
        </div>
      </div>

      {/* Breakdowns */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Top Services */}
        <Card>
          <CardHeader className="border-b border-[var(--border)] pb-3.5">
            <CardTitle className="flex items-center gap-2 text-[15px] font-semibold">
              <Scissors className="size-4 text-[var(--primary)]" strokeWidth={1.75} />
              <span>الخدمات الأكثر طلباً</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            {summary.topServices.length === 0 ? (
              <p className="rounded-[8px] bg-[var(--surface-secondary)] p-6 text-center text-xs text-[var(--text-muted)]">
                لا توجد خدمات مسجلة في هذه الفترة.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {summary.topServices.map((item) => (
                  <div
                    key={item.service_name}
                    className="flex items-center justify-between gap-3 py-3 text-sm transition-colors duration-150 hover:bg-[var(--background)]/40"
                  >
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">
                        {item.service_name}
                      </p>
                      <p className="text-xs tabular-nums text-[var(--text-muted)]">
                        عدد الحجوزات: {formatNumber(item.bookings_count)}
                      </p>
                    </div>
                    <p className="font-semibold text-[var(--bronze)]">
                      <CurrencyText
                        amount={item.revenue}
                        symbol={settings.currency_symbol}
                      />
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Staff Statistics */}
        <Card>
          <CardHeader className="border-b border-[var(--border)] pb-3.5">
            <CardTitle className="flex items-center gap-2 text-[15px] font-semibold">
              <Users className="size-4 text-[var(--primary)]" strokeWidth={1.75} />
              <span>إحصائيات الموظفين</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            {summary.staffBreakdown.length === 0 ? (
              <p className="rounded-[8px] bg-[var(--surface-secondary)] p-6 text-center text-xs text-[var(--text-muted)]">
                لا توجد بيانات موظفين في هذه الفترة.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {summary.staffBreakdown.map((item) => (
                  <div
                    key={item.staff_id}
                    className="flex flex-col gap-2 py-3 text-sm transition-colors duration-150 hover:bg-[var(--background)]/40 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="size-2.5 rounded-full border border-black/10"
                          style={{ backgroundColor: item.calendar_color }}
                        />
                        <span className="font-medium text-[var(--text-primary)]">
                          {item.staff_name}
                        </span>
                      </div>
                      <p className="text-xs tabular-nums text-[var(--text-muted)]">
                        الإجمالي: {toArabicDigits(item.total_appointments)} •
                        مكتملة: {toArabicDigits(item.completed_appointments)} •
                        ملغاة: {toArabicDigits(item.cancelled_appointments)} •
                        عدم حضور: {toArabicDigits(item.no_show_appointments)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--bronze)]">
                      <BarChart3 className="size-4 text-[var(--primary)]" aria-hidden="true" />
                      <span>
                        <CurrencyText
                          amount={item.revenue}
                          symbol={settings.currency_symbol}
                        />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
