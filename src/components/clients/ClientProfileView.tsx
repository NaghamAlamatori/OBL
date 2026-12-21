import * as React from "react";
import { Link } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  CalendarDays,
  Edit,
  Loader2,
  Mail,
  Phone,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CurrencyText } from "@/components/ui/CurrencyText";
import { broadcastSalonChange } from "@/hooks/useSalonRealtime";
import { useAuth } from "@/contexts/AuthContext";
import {
  formatNumber,
  MIN_BIRTH_DATE,
  toArabicDigits,
  validateBirthDate,
} from "@/lib/utils";
import type {
  AppointmentStatus,
  AppointmentWithRelations,
  Client,
  SalonSettings,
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

interface ClientProfileViewProps {
  initialClient: Client;
  stats: {
    totalAppointments: number;
    totalSpent: number;
    lastVisit: string | null;
  };
  appointments: AppointmentWithRelations[];
  settings: SalonSettings;
  today: string;
}

export function ClientProfileView({
  initialClient,
  stats,
  appointments,
  settings,
  today,
}: ClientProfileViewProps) {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [client, setClient] = React.useState<Client>(initialClient);
  const [editOpen, setEditOpen] = React.useState(false);

  const [fullName, setFullName] = React.useState(client.full_name);
  const [mobileNumber, setMobileNumber] = React.useState(client.mobile_number);
  const [email, setEmail] = React.useState(client.email ?? "");
  const [dateOfBirth, setDateOfBirth] = React.useState(
    client.date_of_birth ?? ""
  );
  const [notes, setNotes] = React.useState(client.notes ?? "");
  const [adminNotes, setAdminNotes] = React.useState(client.admin_notes ?? "");

  const [saving, setSaving] = React.useState(false);
  const [savingNote, setSavingNote] = React.useState(false);
  const [noteSaved, setNoteSaved] = React.useState(false);
  const [archiving, setArchiving] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const handleSaveAdminNote = async () => {
    setSavingNote(true);
    setNoteSaved(false);
    try {
      const res = await fetch(`/api/clients/${client.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ admin_notes: adminNotes.trim() || null }),
      });
      const data = await res.json();
      if (res.ok && data.client) {
        setClient(data.client);
        setAdminNotes(data.client.admin_notes ?? "");
        setNoteSaved(true);
        broadcastSalonChange("clients");
      }
    } finally {
      setSavingNote(false);
    }
  };

  const upcomingAppointments = appointments.filter(
    (a) => a.status === "scheduled" && a.appointment_date >= today
  );
  const historyAppointments = appointments;

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim()) {
      setErrorMessage("البريد الإلكتروني مطلوب.");
      return;
    }
    if (!dateOfBirth.trim()) {
      setErrorMessage("تاريخ الميلاد مطلوب.");
      return;
    }
    const dobError = validateBirthDate(dateOfBirth, today);
    if (dobError) {
      setErrorMessage(dobError);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/clients/${client.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          mobile_number: mobileNumber,
          email: email.trim(),
          date_of_birth: dateOfBirth.trim(),
          notes: notes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error ?? "تعذر تحديث بيانات العميل.");
        return;
      }
      setClient(data.client);
      setEditOpen(false);
      broadcastSalonChange("clients");
    } catch {
      setErrorMessage("حدث خطأ أثناء حفظ التعديلات.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async () => {
    setArchiving(true);
    try {
      const res = await fetch(`/api/clients/${client.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_archived: !client.is_archived }),
      });
      const data = await res.json();
      if (res.ok) {
        setClient(data.client);
        broadcastSalonChange("clients");
      }
    } finally {
      setArchiving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link
            to="/clients"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--bronze)]"
          >
            <ArrowRight className="size-3.5" />
            <span>العودة إلى دليل العملاء</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] font-semibold text-[var(--text-primary)] sm:text-[26px]">
              {client.full_name}
            </h1>
            {client.is_archived && <Badge variant="neutral">مؤرشف</Badge>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/appointments/new"
            className="inline-flex h-[42px] items-center gap-2 rounded-[8px] border border-transparent bg-[var(--primary-hover)] px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-[var(--bronze)]"
          >
            <Plus className="size-4" />
            <span>حجز موعد</span>
          </Link>
          {isAdmin && (
            <>
              <Button
                type="button"
                variant="outline"
                className="h-[42px]"
                onClick={() => {
                  setFullName(client.full_name);
                  setMobileNumber(client.mobile_number);
                  setEmail(client.email ?? "");
                  setDateOfBirth(client.date_of_birth ?? "");
                  setNotes(client.notes ?? "");
                  setErrorMessage(null);
                  setEditOpen(true);
                }}
              >
                <Edit className="size-4 text-gold" />
                <span>تعديل البيانات</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="h-[42px]"
                disabled={archiving}
                onClick={handleToggleArchive}
              >
                {client.is_archived ? (
                  <>
                    <ArchiveRestore className="size-4" />
                    <span>استعادة</span>
                  </>
                ) : (
                  <>
                    <Archive className="size-4" />
                    <span>أرشفة</span>
                  </>
                )}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* KPI Summary */}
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
              إجمالي الإنفاق التاريخي
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="text-xl font-bold text-bronze sm:text-2xl">
              <CurrencyText
                amount={stats.totalSpent}
                symbol={settings.currency_symbol}
              />
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-1">
            <CardTitle className="text-xs font-medium text-taupe-ink">
              آخر زيارة مكتملة
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="font-brand text-base font-bold tabular-nums text-espresso bidi-ltr">
              {stats.lastVisit ? toArabicDigits(stats.lastVisit) : "—"}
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
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Personal Info */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">المعلومات الشخصية</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-taupe-ink">رقم الهاتف</span>
              <span className="inline-flex items-center gap-1.5 font-brand font-semibold tabular-nums text-espresso bidi-ltr">
                <Phone className="size-3.5 text-gold" aria-hidden="true" />
                {toArabicDigits(client.mobile_number)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-taupe-ink">البريد الإلكتروني</span>
              <span className="inline-flex items-center gap-1.5 text-xs text-espresso bidi-ltr">
                <Mail className="size-3.5 text-taupe-ink" aria-hidden="true" />
                {client.email ?? "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-taupe-ink">تاريخ الميلاد</span>
              <span className="font-brand tabular-nums text-espresso bidi-ltr">
                {client.date_of_birth ? toArabicDigits(client.date_of_birth) : "—"}
              </span>
            </div>
            <div className="border-t border-[var(--border)] pt-3">
              <p className="mb-1 text-xs font-semibold text-[var(--text-muted)]">
                ملاحظات عامة
              </p>
              <p className="rounded-[8px] bg-[var(--surface-secondary)] p-3 text-xs text-[var(--text-primary)]">
                {client.notes || "لا توجد ملاحظات مسجلة."}
              </p>
            </div>
            {isAdmin && (
              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <Label htmlFor="admin-client-note">
                  ملاحظات خاصة بالمدير (سرية)
                </Label>
                <Textarea
                  id="admin-client-note"
                  value={adminNotes}
                  onChange={(e) => {
                    setAdminNotes(e.target.value);
                    setNoteSaved(false);
                  }}
                  placeholder="إضافة ملاحظة سرية تظهر للمدير فقط..."
                  className="min-h-20 text-xs"
                />
                <div className="flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={savingNote}
                    onClick={handleSaveAdminNote}
                  >
                    {savingNote && (
                      <Loader2 className="size-3.5 motion-safe:animate-spin" />
                    )}
                    <span>حفظ الملاحظة</span>
                  </Button>
                  {noteSaved && (
                    <span className="text-[11px] font-medium text-[var(--success-ink)]">
                      تم الحفظ
                    </span>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Appointments History & Upcoming */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarDays className="size-4 text-gold" aria-hidden="true" />
              <span>سجل المواعيد الكامل ({formatNumber(historyAppointments.length)})</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {historyAppointments.length === 0 ? (
              <p className="rounded-xl bg-ivory-soft p-6 text-center text-xs text-taupe-ink">
                لا توجد مواعيد مسجلة لهذا العميل حتى الآن.
              </p>
            ) : (
              <div className="space-y-3">
                {historyAppointments.map((appt) => {
                  const meta = STATUS_META[appt.status];
                  return (
                    <Link
                      key={appt.id}
                      to={`/appointments/${appt.id}`}
                      className="flex flex-col gap-2 rounded-xl border border-border bg-white p-4 transition-colors hover:bg-ivory-soft/50 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 font-brand text-xs font-bold tabular-nums">
                          <span className="bidi-ltr text-espresso">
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
                          {appt.services
                            .map((s) => s.service_name_snapshot)
                            .join(" + ")}
                        </p>
                        <p className="text-xs text-taupe-ink">
                          الموظف: {appt.staff?.full_name}
                        </p>
                      </div>

                      <div className="text-start sm:text-end">
                        <p className="text-sm font-bold text-bronze">
                          <CurrencyText
                            amount={appt.final_price}
                            symbol={settings.currency_symbol}
                          />
                        </p>
                        {appt.discount > 0 && (
                          <p className="text-[11px] text-taupe-ink">
                            خصم:{" "}
                            <CurrencyText
                              amount={appt.discount}
                              symbol={settings.currency_symbol}
                            />
                          </p>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Edit Dialog (Admin only) */}
      {isAdmin && (
        <Dialog
          open={editOpen}
          onOpenChange={setEditOpen}
          title="تعديل بيانات العميل"
        >
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-client-name">الاسم الكامل *</Label>
              <Input
                id="edit-client-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-client-mobile">رقم الجوال *</Label>
              <Input
                id="edit-client-mobile"
                required
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                dir="ltr"
                className="text-end"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-client-email">البريد الإلكتروني *</Label>
                <Input
                  id="edit-client-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  dir="ltr"
                  className="text-end"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-client-dob">تاريخ الميلاد *</Label>
                <Input
                  id="edit-client-dob"
                  type="date"
                  required
                  min={MIN_BIRTH_DATE}
                  max={today}
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-client-notes">ملاحظات</Label>
              <Textarea
                id="edit-client-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-900"
              >
                {errorMessage}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditOpen(false)}
              >
                إلغاء
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" />}
                <span>حفظ التغييرات</span>
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
