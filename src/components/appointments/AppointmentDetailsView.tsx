import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Ban,
  CalendarDays,
  CheckCircle2,
  Clock,
  Edit,
  Loader2,
  Phone,
  Scissors,
  Trash2,
  User,
  UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { CurrencyText } from "@/components/ui/CurrencyText";
import { broadcastSalonChange } from "@/hooks/useSalonRealtime";
import { useAuth } from "@/contexts/AuthContext";
import { toArabicDigits } from "@/lib/utils";
import type {
  AppointmentStatus,
  AppointmentWithRelations,
  HairLength,
  SalonSettings,
} from "@/types/database";

const STATUS_LABELS: Record<
  AppointmentStatus,
  { label: string; variant: "default" | "success" | "destructive" | "gold" }
> = {
  scheduled: { label: "مجدول", variant: "default" },
  completed: { label: "مكتمل", variant: "success" },
  cancelled: { label: "ملغي", variant: "destructive" },
  no_show: { label: "عدم حضور", variant: "gold" },
};

const HAIR_LENGTH_LABELS: Record<HairLength, string> = {
  short: "قصير",
  medium: "متوسط",
  long: "طويل",
  very_long: "طويل جداً",
};

export function AppointmentDetailsView({
  appointment: initialAppointment,
  settings,
}: {
  appointment: AppointmentWithRelations;
  settings: SalonSettings;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [appointment, setAppointment] =
    React.useState<AppointmentWithRelations>(initialAppointment);
  const [updatingStatus, setUpdatingStatus] =
    React.useState<AppointmentStatus | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const statusMeta = STATUS_LABELS[appointment.status];

  const handleStatusChange = async (nextStatus: AppointmentStatus) => {
    setErrorMessage(null);
    setUpdatingStatus(nextStatus);
    try {
      const res = await fetch(`/api/appointments/${appointment.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statusOnly: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error ?? "تعذر تحديث حالة الموعد.");
        return;
      }
      setAppointment(data.appointment);
      broadcastSalonChange("appointments");
    } catch {
      setErrorMessage("حدث خطأ أثناء تحديث حالة الموعد.");
    } finally {
      setUpdatingStatus(null);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/appointments/${appointment.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error ?? "تعذر حذف الموعد.");
        setDeleteDialogOpen(false);
        return;
      }
      broadcastSalonChange("appointments");
      navigate("/");
    } catch {
      setErrorMessage("حدث خطأ أثناء الحذف.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--bronze)]"
          >
            <ArrowRight className="size-3.5" />
            <span>العودة إلى التقويم</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] font-semibold text-[var(--text-primary)] sm:text-[26px]">
              تفاصيل الموعد
            </h1>
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
          </div>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/appointments/${appointment.id}/edit`}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-secondary)]"
            >
              <Edit className="size-4 text-[var(--primary)]" />
              <span>تعديل</span>
            </Link>
            <Button
              type="button"
              variant="destructive"
              onClick={() => setDeleteDialogOpen(true)}
            >
              <Trash2 className="size-4" />
              <span>حذف</span>
            </Button>
          </div>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-900"
        >
          {errorMessage}
        </div>
      )}

      {/* Status Management Bar */}
      {isAdmin && (
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2.5 p-4">
          <span className="text-xs font-bold text-taupe-ink me-2">
            تغيير حالة الموعد:
          </span>
          <Button
            type="button"
            size="sm"
            variant={appointment.status === "completed" ? "default" : "outline"}
            disabled={
              updatingStatus !== null || appointment.status === "completed"
            }
            onClick={() => handleStatusChange("completed")}
          >
            {updatingStatus === "completed" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="size-3.5 text-emerald-700" />
            )}
            <span>تحديد كمكتمل</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant={appointment.status === "no_show" ? "default" : "outline"}
            disabled={
              updatingStatus !== null || appointment.status === "no_show"
            }
            onClick={() => handleStatusChange("no_show")}
          >
            {updatingStatus === "no_show" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <UserX className="size-3.5 text-amber-700" />
            )}
            <span>عدم حضور</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant={
              appointment.status === "cancelled" ? "destructive" : "outline"
            }
            disabled={
              updatingStatus !== null || appointment.status === "cancelled"
            }
            onClick={() => handleStatusChange("cancelled")}
          >
            {updatingStatus === "cancelled" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Ban className="size-3.5 text-red-700" />
            )}
            <span>إلغاء الموعد</span>
          </Button>

          {appointment.status !== "scheduled" && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={updatingStatus !== null}
              onClick={() => handleStatusChange("scheduled")}
            >
              <span>إعادة إلى مجدول</span>
            </Button>
          )}
        </CardContent>
      </Card>
      )}

      {/* Main Details Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Scissors className="size-4 text-gold" />
              <span>الخدمات المحجوزة والتكلفة</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="divide-y divide-border rounded-xl border border-border">
              {appointment.services.map((svc) => (
                <div
                  key={svc.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-bold text-espresso">
                      {svc.service_name_snapshot}
                    </p>
                    <p className="font-brand text-xs tabular-nums text-taupe-ink">
                      المدة: {toArabicDigits(svc.duration_snapshot)} دقيقة
                    </p>
                  </div>
                  <p className="font-bold text-bronze">
                    <CurrencyText
                      amount={svc.price_snapshot}
                      symbol={settings.currency_symbol}
                    />
                  </p>
                </div>
              ))}
            </div>

            <div className="space-y-2 rounded-xl bg-ivory-soft p-4 text-sm">
              <div className="flex items-center justify-between text-taupe-ink">
                <span>السعر الإجمالي</span>
                <span>
                  <CurrencyText
                    amount={appointment.total_price}
                    symbol={settings.currency_symbol}
                  />
                </span>
              </div>
              <div className="flex items-center justify-between text-taupe-ink">
                <span>الخصم</span>
                <span>
                  <CurrencyText
                    amount={appointment.discount}
                    symbol={settings.currency_symbol}
                  />
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-2 text-base font-bold text-espresso">
                <span>السعر النهائي</span>
                <span className="text-bronze">
                  <CurrencyText
                    amount={appointment.final_price}
                    symbol={settings.currency_symbol}
                  />
                </span>
              </div>
            </div>

            {(appointment.hair_length ||
              appointment.future_plan ||
              appointment.notes) && (
              <div className="space-y-3 border-t border-border pt-4 text-sm">
                {appointment.hair_length && (
                  <p>
                    <span className="font-bold text-taupe-ink">طول الشعر: </span>
                    <span className="font-semibold text-espresso">
                      {HAIR_LENGTH_LABELS[appointment.hair_length]}
                    </span>
                  </p>
                )}
                {appointment.future_plan && (
                  <p>
                    <span className="font-bold text-taupe-ink">
                      الخطة المستقبلية:{" "}
                    </span>
                    <span className="text-espresso">
                      {appointment.future_plan}
                    </span>
                  </p>
                )}
                {appointment.notes && (
                  <p>
                    <span className="font-bold text-taupe-ink">ملاحظات: </span>
                    <span className="text-espresso">{appointment.notes}</span>
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Client & Schedule Info */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarDays className="size-4 text-gold" />
                <span>الموعد والموظف</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-taupe-ink">التاريخ</span>
                <span className="font-brand font-bold tabular-nums text-espresso bidi-ltr">
                  {toArabicDigits(appointment.appointment_date)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-taupe-ink">الوقت</span>
                <span className="inline-flex items-center gap-1.5 font-brand font-bold tabular-nums text-espresso bidi-ltr">
                  <Clock className="size-3.5 text-gold" aria-hidden="true" />
                  {toArabicDigits(appointment.start_time)} -{" "}
                  {toArabicDigits(appointment.end_time)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-taupe-ink">الموظف</span>
                <Link
                  to={`/staff/${appointment.staff_id}`}
                  className="inline-flex items-center gap-2 font-bold text-bronze hover:underline"
                >
                  <span
                    className="size-3 rounded-full"
                    style={{
                      backgroundColor:
                        appointment.staff?.calendar_color ?? "#94B7DA",
                    }}
                  />
                  <span>{appointment.staff?.full_name}</span>
                </Link>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <User className="size-4 text-gold" />
                <span>بيانات العميل</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div>
                <Link
                  to={`/clients/${appointment.client_id}`}
                  className="text-base font-bold text-bronze hover:underline"
                >
                  {appointment.client?.full_name}
                </Link>
              </div>
              {appointment.client?.mobile_number && (
                <div className="flex items-center gap-2 font-brand tabular-nums text-espresso">
                  <Phone className="size-4 text-taupe-ink" aria-hidden="true" />
                  <span className="bidi-ltr">
                    {toArabicDigits(appointment.client.mobile_number)}
                  </span>
                </div>
              )}
              {appointment.client?.email && (
                <p className="text-xs text-taupe-ink bidi-ltr">
                  {appointment.client.email}
                </p>
              )}
              {appointment.client?.notes && (
                <p className="rounded-xl bg-ivory-soft p-3 text-xs text-espresso">
                  {appointment.client.notes}
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title="تأكيد حذف الموعد"
        description="سيتم حذف هذا الموعد نهائياً من جدول التقويم. هل تريد المتابعة؟"
      >
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setDeleteDialogOpen(false)}
          >
            تراجع
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleting}
            onClick={handleDelete}
          >
            {deleting && <Loader2 className="size-4 animate-spin" />}
            <span>تأكيد الحذف</span>
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
