import * as React from "react";
import {
  CheckCircle2,
  DatabaseBackup,
  Download,
  Loader2,
  Palette,
  Save,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/layout/PageHeader";
import { STAFF_CALENDAR_COLOR_PRESETS } from "@/lib/constants/colors";
import { broadcastSalonChange } from "@/hooks/useSalonRealtime";
import { cn, toArabicDigits } from "@/lib/utils";
import type { CalendarViewType, SalonSettings, Staff } from "@/types/database";

export function SettingsView({
  initialSettings,
  initialStaff,
}: {
  initialSettings: SalonSettings;
  initialStaff: Staff[];
}) {
  const [loungeName, setLoungeName] = React.useState(
    initialSettings.lounge_name
  );
  const [workStartTime, setWorkStartTime] = React.useState(
    initialSettings.work_start_time
  );
  const [workEndTime, setWorkEndTime] = React.useState(
    initialSettings.work_end_time
  );
  const [defaultView, setDefaultView] = React.useState<CalendarViewType>(
    initialSettings.default_calendar_view
  );
  const [slotInterval, setSlotInterval] = React.useState(
    String(initialSettings.slot_interval_minutes)
  );

  const [staffList, setStaffList] = React.useState<Staff[]>(initialStaff);
  const [savingSettings, setSavingSettings] = React.useState(false);
  const [savingStaffId, setSavingStaffId] = React.useState<string | null>(null);
  const [totpEnabled, setTotpEnabled] = React.useState<boolean>(false);
  const [totpSecret, setTotpSecret] = React.useState<string | null>(null);
  const [totpCode, setTotpCode] = React.useState("");
  const [totpLoading, setTotpLoading] = React.useState(false);
  const [totpMsg, setTotpMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    fetch("/api/auth/2fa/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (typeof d.enabled === "boolean") setTotpEnabled(d.enabled);
      })
      .catch(() => {});
  }, []);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg(null);
    setErrorMsg(null);
    if (!loungeName.trim() || !workStartTime || !workEndTime) {
      setErrorMsg("يرجى تعبئة جميع الحقول المطلوبة (*).");
      return;
    }
    setSavingSettings(true);

    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lounge_name: loungeName,
          work_start_time: workStartTime,
          work_end_time: workEndTime,
          default_calendar_view: defaultView,
          slot_interval_minutes: Number(slotInterval),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "تعذر حفظ الإعدادات.");
        return;
      }

      if (data.settings) {
        setLoungeName(data.settings.lounge_name);
        setWorkStartTime(data.settings.work_start_time);
        setWorkEndTime(data.settings.work_end_time);
        setDefaultView(data.settings.default_calendar_view);
        setSlotInterval(String(data.settings.slot_interval_minutes));
      }

      broadcastSalonChange("settings");
      setSuccessMsg("تم حفظ إعدادات الصالون بنجاح.");
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم.");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleStaffColorChange = async (member: Staff, hex: string) => {
    setSavingStaffId(member.id);
    setStaffList((prev) =>
      prev.map((s) =>
        s.id === member.id ? { ...s, calendar_color: hex } : s
      )
    );
    try {
      const res = await fetch(`/api/staff/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ calendar_color: hex }),
      });
      if (res.ok) {
        broadcastSalonChange("staff");
      }
    } finally {
      setSavingStaffId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="الإعدادات"
        subtitle="تخصيص معلومات الصالون وساعات العمل وإعدادات التقويم وألوان الموظفين"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main Settings Form */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg">إعدادات الصالون والتقويم</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSettings} noValidate className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="set-lounge-name">اسم الصالون *</Label>
                <Input
                  id="set-lounge-name"
                  required
                  value={loungeName}
                  onChange={(e) => setLoungeName(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="set-work-start">بداية العمل *</Label>
                  <div className="relative flex min-h-[42px] w-full items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-sm tabular-nums text-[var(--text-primary)] focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary)]/25">
                    <span className="bidi-ltr">{toArabicDigits(workStartTime)}</span>
                    <input
                      id="set-work-start"
                      type="time"
                      required
                      value={workStartTime}
                      onChange={(e) => setWorkStartTime(e.target.value)}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="set-work-end">نهاية العمل *</Label>
                  <div className="relative flex min-h-[42px] w-full items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-sm tabular-nums text-[var(--text-primary)] focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary)]/25">
                    <span className="bidi-ltr">{toArabicDigits(workEndTime)}</span>
                    <input
                      id="set-work-end"
                      type="time"
                      required
                      value={workEndTime}
                      onChange={(e) => setWorkEndTime(e.target.value)}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="set-default-view">
                    العرض الافتراضي للتقويم
                  </Label>
                  <Select
                    id="set-default-view"
                    value={defaultView}
                    onChange={(e) =>
                      setDefaultView(e.target.value as CalendarViewType)
                    }
                  >
                    <option value="timeGridWeek">أسبوعي</option>
                    <option value="timeGridDay">يومي</option>
                    <option value="dayGridMonth">شهري</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="set-slot-interval">
                    الفاصل الزمني للتقويم
                  </Label>
                  <Select
                    id="set-slot-interval"
                    value={slotInterval}
                    onChange={(e) => setSlotInterval(e.target.value)}
                  >
                    <option value="15">15 دقيقة</option>
                    <option value="30">30 دقيقة</option>
                    <option value="60">60 دقيقة</option>
                  </Select>
                </div>
              </div>

              {successMsg && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
                  <CheckCircle2 className="size-4 text-emerald-700" />
                  <span>{successMsg}</span>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-900"
                >
                  {errorMsg}
                </div>
              )}

              <Button type="submit" disabled={savingSettings}>
                {savingSettings ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}
                <span>حفظ الإعدادات</span>
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Right Column: Staff Colors + Backup & Security */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Palette className="size-4 text-gold" />
                <span>ألوان الموظفين في التقويم</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {staffList.map((member) => (
                <div
                  key={member.id}
                  className="rounded-xl border border-border bg-ivory/40 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-espresso">
                    <span>{member.full_name}</span>
                    {savingStaffId === member.id && (
                      <Loader2 className="size-3.5 animate-spin text-gold" />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {STAFF_CALENDAR_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() =>
                          handleStaffColorChange(member, preset.hex)
                        }
                        title={preset.name}
                        className={cn(
                          "size-7 rounded-[6px] border-2 cursor-pointer transition-colors duration-150",
                          member.calendar_color.toUpperCase() ===
                            preset.hex.toUpperCase()
                            ? "border-[var(--text-primary)] ring-2 ring-[var(--primary)]/35"
                            : "border-transparent"
                        )}
                        style={{ backgroundColor: preset.hex }}
                        aria-label={`${member.full_name} - ${preset.name}`}
                      />
                    ))}
                    <input
                      type="color"
                      value={member.calendar_color}
                      onChange={(e) =>
                        handleStaffColorChange(member, e.target.value)
                      }
                      className="h-7 w-9 cursor-pointer rounded-md border border-border bg-white p-0.5"
                      aria-label={`لون مخصص لـ ${member.full_name}`}
                    />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <DatabaseBackup className="size-4 text-gold" />
                <span>النسخ الاحتياطي والأمان</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <a
                href="/api/settings/backup?type=sqlite"
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--primary-hover)] px-4 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-[var(--bronze)]"
              >
                <Download className="size-4" />
                <span>تنزيل نسخة قاعدة البيانات (.db)</span>
              </a>
              <a
                href="/api/settings/backup?type=json"
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-secondary)]"
              >
                <Download className="size-4 text-[var(--primary)]" />
                <span>تصدير كامل البيانات (JSON)</span>
              </a>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="size-4 text-gold" />
                <span>المصادقة الثنائية (2FA) لحساب المدير</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {totpEnabled ? (
                <div className="space-y-3">
                  <p className="rounded-[8px] border border-[var(--success)]/35 bg-[var(--success-soft)] px-3 py-2 font-medium text-[var(--success-ink)]">
                    المصادقة الثنائية مفعّلة لحساب المدير.
                  </p>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={totpLoading}
                    onClick={async () => {
                      setTotpLoading(true);
                      setTotpMsg(null);
                      try {
                        const res = await fetch("/api/auth/2fa/disable", {
                          method: "POST",
                        });
                        if (res.ok) {
                          setTotpEnabled(false);
                          setTotpSecret(null);
                          setTotpCode("");
                          setTotpMsg("تم تعطيل المصادقة الثنائية.");
                        }
                      } finally {
                        setTotpLoading(false);
                      }
                    }}
                  >
                    تعطيل 2FA
                  </Button>
                </div>
              ) : totpSecret ? (
                <div className="space-y-3">
                  <p className="text-[var(--text-muted)]">
                    أضيفي هذا المفتاح في تطبيق المصادقة (مثل Google Authenticator) ثم أدخلي الرمز المكوّن من 6 أرقام:
                  </p>
                  <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-secondary)] p-2.5 text-center font-mono text-xs font-semibold tracking-widest text-[var(--text-primary)] select-all">
                    {totpSecret}
                  </div>
                  <Input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="أدخلي الرمز (6 أرقام)"
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={totpLoading}
                      onClick={async () => {
                        setTotpLoading(true);
                        setTotpMsg(null);
                        try {
                          const res = await fetch("/api/auth/2fa/enable", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ code: totpCode }),
                          });
                          const data = await res.json();
                          if (res.ok && data.enabled) {
                            setTotpEnabled(true);
                            setTotpSecret(null);
                            setTotpCode("");
                            setTotpMsg("تم تفعيل المصادقة الثنائية بنجاح.");
                          } else {
                            setTotpMsg(data.error ?? "رمز غير صحيح.");
                          }
                        } finally {
                          setTotpLoading(false);
                        }
                      }}
                    >
                      تفعيل وتأكيد
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setTotpSecret(null);
                        setTotpCode("");
                      }}
                    >
                      إلغاء
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-[var(--text-muted)]">
                    تضيف طبقة حماية إضافية عند تسجيل دخول المدير عبر رمز مؤقت من تطبيق المصادقة.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={totpLoading}
                    onClick={async () => {
                      setTotpLoading(true);
                      setTotpMsg(null);
                      try {
                        const res = await fetch("/api/auth/2fa/setup", {
                          method: "POST",
                        });
                        const data = await res.json();
                        if (res.ok && data.secret) {
                          setTotpSecret(data.secret);
                        }
                      } finally {
                        setTotpLoading(false);
                      }
                    }}
                  >
                    إعداد وتفعيل 2FA
                  </Button>
                </div>
              )}
              {totpMsg && (
                <p className="font-medium text-[var(--bronze)]">{totpMsg}</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
