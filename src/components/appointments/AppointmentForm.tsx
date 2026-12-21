import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  Search,
  UserPlus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CurrencyText } from "@/components/ui/CurrencyText";
import { OffDayForm } from "@/components/off-days/OffDayForm";
import { StaffBreakForm } from "@/components/staff/StaffBreakForm";
import { useAuth } from "@/contexts/AuthContext";
import { broadcastSalonChange } from "@/hooks/useSalonRealtime";
import {
  cn,
  formatCurrency,
  MIN_BIRTH_DATE,
  toArabicDigits,
  validateBirthDate,
} from "@/lib/utils";
import type {
  AppointmentWithRelations,
  Client,
  HairLength,
  SalonSettings,
  Service,
  Staff,
} from "@/types/database";

interface SelectedServiceLine {
  service_id: string | null;
  service_name_snapshot: string;
  price_snapshot: number;
  duration_snapshot: number;
}

interface AppointmentFormProps {
  staff: Staff[];
  services: Service[];
  settings: SalonSettings;
  initialDate?: string;
  initialTime?: string;
  initialStaffId?: string;
  initialMode?: "appointment" | "offday" | "break";
  existingAppointment?: AppointmentWithRelations | null;
}

export function AppointmentForm({
  staff,
  services,
  settings,
  initialDate,
  initialTime,
  initialStaffId,
  initialMode = "appointment",
  existingAppointment,
}: AppointmentFormProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const isEditing = Boolean(existingAppointment);

  const [mode, setMode] = React.useState<"appointment" | "offday" | "break">(
    isEditing ? "appointment" : isAdmin ? initialMode : "appointment"
  );

  // Client selection & autocomplete
  const [selectedClient, setSelectedClient] = React.useState<Pick<
    Client,
    "id" | "full_name" | "mobile_number" | "email" | "date_of_birth" | "notes"
  > | null>(existingAppointment?.client ?? null);
  const [clientQuery, setClientQuery] = React.useState(
    existingAppointment?.client?.full_name ?? ""
  );
  const [clientResults, setClientResults] = React.useState<Client[]>([]);
  const [searchingClients, setSearchingClients] = React.useState(false);
  const [dropdownOpen, setDropdownOpen] = React.useState(false);
  const [activeOptionIndex, setActiveOptionIndex] = React.useState(-1);

  // New client dialog
  const [newClientDialogOpen, setNewClientDialogOpen] = React.useState(false);
  const [newClientName, setNewClientName] = React.useState("");
  const [newClientMobile, setNewClientMobile] = React.useState("");
  const [newClientEmail, setNewClientEmail] = React.useState("");
  const [newClientDob, setNewClientDob] = React.useState("");
  const [newClientNotes, setNewClientNotes] = React.useState("");
  const [savingNewClient, setSavingNewClient] = React.useState(false);
  const [newClientError, setNewClientError] = React.useState<string | null>(
    null
  );

  // Appointment scheduling fields
  const todayStr = React.useMemo(
    () =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: settings.timezone,
      }).format(new Date()),
    [settings.timezone]
  );

  const [appointmentDate, setAppointmentDate] = React.useState(
    existingAppointment?.appointment_date ?? initialDate ?? todayStr
  );
  const [startTime, setStartTime] = React.useState(
    existingAppointment?.start_time ??
      initialTime ??
      settings.work_start_time.slice(0, 5)
  );
  const [staffId, setStaffId] = React.useState(
    existingAppointment?.staff_id ?? initialStaffId ?? ""
  );

  // Services & pricing
  const [selectedServices, setSelectedServices] = React.useState<
    SelectedServiceLine[]
  >(
    existingAppointment?.services.map((s) => ({
      service_id: s.service_id,
      service_name_snapshot: s.service_name_snapshot,
      price_snapshot: s.price_snapshot,
      duration_snapshot: s.duration_snapshot,
    })) ?? []
  );
  const [servicePickerId, setServicePickerId] = React.useState("");
  const [manualTotalPrice, setManualTotalPrice] = React.useState<string>(
    existingAppointment ? String(existingAppointment.total_price) : "0"
  );
  const [priceManuallyEdited, setPriceManuallyEdited] =
    React.useState<boolean>(Boolean(existingAppointment));
  const [discount, setDiscount] = React.useState<string>(
    existingAppointment ? String(existingAppointment.discount) : "0"
  );
  const [hairLength, setHairLength] = React.useState<HairLength | "">(
    existingAppointment?.hair_length ?? ""
  );
  const [futurePlan, setFuturePlan] = React.useState(
    existingAppointment?.future_plan ?? ""
  );
  const [notes, setNotes] = React.useState(existingAppointment?.notes ?? "");

  // Availability check
  const [availability, setAvailability] = React.useState<{
    available: boolean;
    message?: string;
    endTime?: string | null;
  }>({ available: true, endTime: existingAppointment?.end_time ?? null });
  const [checkingAvailability, setCheckingAvailability] = React.useState(false);

  const [submitting, setSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const totalDurationMinutes = React.useMemo(() => {
    if (selectedServices.length === 0) {
      return settings.default_duration_minutes;
    }
    return selectedServices.reduce((sum, s) => sum + s.duration_snapshot, 0);
  }, [selectedServices, settings.default_duration_minutes]);

  const summedServicesPrice = React.useMemo(
    () => selectedServices.reduce((sum, s) => sum + s.price_snapshot, 0),
    [selectedServices]
  );

  const effectiveTotalPrice = React.useMemo(() => {
    const num = Number(manualTotalPrice);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  }, [manualTotalPrice]);

  const effectiveDiscount = React.useMemo(() => {
    const num = Number(discount);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  }, [discount]);

  const finalPrice = Math.max(0, effectiveTotalPrice - effectiveDiscount);

  // Client search with debounce
  React.useEffect(() => {
    if (!dropdownOpen) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchingClients(true);
      try {
        const res = await fetch(
          `/api/clients/search?q=${encodeURIComponent(clientQuery)}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = await res.json();
        setClientResults(data.clients ?? []);
      } catch {
        // Aborted
      } finally {
        setSearchingClients(false);
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [clientQuery, dropdownOpen]);

  // Live availability validation
  React.useEffect(() => {
    if (!staffId || !appointmentDate || !startTime) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCheckingAvailability(true);
      try {
        const params = new URLSearchParams({
          staffId,
          date: appointmentDate,
          startTime,
          duration: String(totalDurationMinutes),
        });
        if (existingAppointment?.id) {
          params.set("excludeId", existingAppointment.id);
        }
        const res = await fetch(
          `/api/appointments/availability?${params.toString()}`,
          { signal: controller.signal }
        );
        const data = await res.json();
        setAvailability(data);
      } catch {
        // Aborted
      } finally {
        setCheckingAvailability(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    staffId,
    appointmentDate,
    startTime,
    totalDurationMinutes,
    existingAppointment?.id,
  ]);

  const effectiveAvailability =
    !staffId || !appointmentDate || !startTime
      ? { available: true, endTime: null, message: undefined }
      : availability;

  const handleSelectClient = (client: Client) => {
    setSelectedClient(client);
    setClientQuery(client.full_name);
    setDropdownOpen(false);
  };

  const handleAddService = (serviceId: string) => {
    if (!serviceId) return;
    const svc = services.find((s) => s.id === serviceId);
    if (!svc) return;

    const nextServices = [
      ...selectedServices,
      {
        service_id: svc.id,
        service_name_snapshot: svc.name,
        price_snapshot: svc.default_price,
        duration_snapshot: svc.duration_minutes,
      },
    ];
    setSelectedServices(nextServices);
    if (!priceManuallyEdited) {
      const nextSum = nextServices.reduce(
        (sum, item) => sum + item.price_snapshot,
        0
      );
      setManualTotalPrice(String(nextSum));
    }
    setServicePickerId("");
  };

  const handleRemoveService = (index: number) => {
    const nextServices = selectedServices.filter((_, idx) => idx !== index);
    setSelectedServices(nextServices);
    if (!priceManuallyEdited) {
      const nextSum = nextServices.reduce(
        (sum, item) => sum + item.price_snapshot,
        0
      );
      setManualTotalPrice(String(nextSum));
    }
  };

  const handleResetPriceToServicesSum = () => {
    setPriceManuallyEdited(false);
    setManualTotalPrice(String(summedServicesPrice));
  };

  const handleCreateNewClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewClientError(null);

    if (!newClientEmail.trim()) {
      setNewClientError("البريد الإلكتروني مطلوب.");
      return;
    }
    if (!newClientDob.trim()) {
      setNewClientError("تاريخ الميلاد مطلوب.");
      return;
    }
    const dobError = validateBirthDate(newClientDob, todayStr);
    if (dobError) {
      setNewClientError(dobError);
      return;
    }

    setSavingNewClient(true);

    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: newClientName,
          mobile_number: newClientMobile,
          email: newClientEmail.trim(),
          date_of_birth: newClientDob.trim(),
          notes: newClientNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNewClientError(data.error ?? "تعذر إنشاء ملف العميل.");
        return;
      }

      broadcastSalonChange("clients");
      handleSelectClient(data.client);
      setNewClientDialogOpen(false);
      setNewClientName("");
      setNewClientMobile("");
      setNewClientEmail("");
      setNewClientDob("");
      setNewClientNotes("");
    } catch {
      setNewClientError("تعذر الاتصال بالخادم.");
    } finally {
      setSavingNewClient(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!selectedClient) {
      setErrorMessage("يرجى اختيار العميل أو إضافة عميل جديد أولاً.");
      return;
    }
    if (!staffId) {
      setErrorMessage("يرجى اختيار الموظف.");
      return;
    }
    if (selectedServices.length === 0) {
      setErrorMessage("يرجى اختيار خدمة واحدة على الأقل.");
      return;
    }
    if (effectiveDiscount > effectiveTotalPrice) {
      setErrorMessage("لا يمكن أن تتجاوز قيمة الخصم السعر الإجمالي.");
      return;
    }
    if (!effectiveAvailability.available) {
      setErrorMessage(
        effectiveAvailability.message ?? "يوجد تعارض في وقت الموعد للموظف المختار."
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        client_id: selectedClient.id,
        staff_id: staffId,
        appointment_date: appointmentDate,
        start_time: startTime,
        services: selectedServices,
        total_price: effectiveTotalPrice,
        discount: effectiveDiscount,
        notes: notes.trim() || null,
        future_plan: futurePlan.trim() || null,
        hair_length: hairLength || null,
        status: existingAppointment?.status ?? "scheduled",
      };

      const url = isEditing
        ? `/api/appointments/${existingAppointment!.id}`
        : "/api/appointments";
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error ?? "تعذر حفظ الموعد.");
        return;
      }

      broadcastSalonChange("appointments");
      navigate(`/appointments/${data.appointment.id}`);
    } catch {
      setErrorMessage("حدث خطأ أثناء حفظ الموعد.");
    } finally {
      setSubmitting(false);
    }
  };

  const activeOrSelectedStaff = staff.filter(
    (s) => s.is_active || s.id === existingAppointment?.staff_id
  );
  const activeServices = services.filter((s) => s.is_active);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="border-b border-[var(--border)] pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-[18px] font-semibold">
              <CalendarClock className="size-[18px] text-[var(--primary)]" strokeWidth={1.75} />
              <span>
                {isEditing
                  ? "تعديل الموعد"
                  : mode === "offday"
                    ? "إضافة يوم عطلة"
                    : mode === "break"
                      ? "إضافة وقت استراحة"
                      : "إضافة موعد جديد"}
              </span>
            </CardTitle>

            {!isEditing && isAdmin && (
              <div
                className="inline-flex h-10 items-center rounded-[8px] border border-[var(--border)] bg-[var(--surface-secondary)] p-0.5"
                role="group"
                aria-label="نوع الحجز"
              >
                <button
                  type="button"
                  aria-pressed={mode === "appointment"}
                  onClick={() => setMode("appointment")}
                  className={cn(
                    "h-full cursor-pointer rounded-[6px] px-4 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
                    mode === "appointment"
                      ? "bg-[var(--surface)] font-semibold text-[var(--bronze)] shadow-xs"
                      : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                >
                  موعد
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "offday"}
                  onClick={() => setMode("offday")}
                  className={cn(
                    "h-full cursor-pointer rounded-[6px] px-4 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
                    mode === "offday"
                      ? "bg-[var(--surface)] font-semibold text-[var(--text-primary)] shadow-xs"
                      : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                >
                  يوم عطلة
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "break"}
                  onClick={() => setMode("break")}
                  className={cn(
                    "h-full cursor-pointer rounded-[6px] px-4 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
                    mode === "break"
                      ? "bg-[var(--surface)] font-semibold text-[var(--text-primary)] shadow-xs"
                      : "font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                >
                  وقت استراحة
                </button>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-5 sm:p-6">
          {mode === "offday" && !isEditing ? (
            <OffDayForm
              staff={staff}
              initialDate={appointmentDate}
              embedded
              onCancel={() => navigate("/")}
            />
          ) : mode === "break" && !isEditing ? (
            <StaffBreakForm
              staff={staff}
              initialDate={appointmentDate}
              initialTime={startTime}
              initialStaffId={staffId}
              onCancel={() => navigate("/")}
            />
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-6">
              {/* Section 1: Client Info */}
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    1. بيانات العميل
                  </h2>
                  <div className="flex items-center gap-2">
                    {selectedClient && (
                      <Link
                        to={`/clients/${selectedClient.id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--bronze)] hover:underline"
                      >
                        <ExternalLink className="size-3.5" />
                        <span>تعديل ملف العميل</span>
                      </Link>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setNewClientName(
                          selectedClient ? "" : clientQuery.trim()
                        );
                        setNewClientDialogOpen(true);
                      }}
                    >
                      <UserPlus className="size-3.5 text-[var(--primary)]" />
                      <span>عميل جديد</span>
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="relative space-y-1.5">
                    <Label htmlFor="client-autocomplete">
                      اسم العميل (بحث بالاسم أو رقم الهاتف) *
                    </Label>
                    <div className="relative">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 start-3.5 size-4 -translate-y-1/2 text-taupe-ink"
                      />
                      <Input
                        id="client-autocomplete"
                        role="combobox"
                        aria-expanded={dropdownOpen}
                        aria-controls="client-search-listbox"
                        aria-autocomplete="list"
                        aria-activedescendant={
                          dropdownOpen && activeOptionIndex >= 0
                            ? `client-option-${activeOptionIndex}`
                            : undefined
                        }
                        value={clientQuery}
                        onFocus={() => setDropdownOpen(true)}
                        onChange={(e) => {
                          setClientQuery(e.target.value);
                          setSelectedClient(null);
                          setActiveOptionIndex(-1);
                          setDropdownOpen(true);
                        }}
                        onKeyDown={(e) => {
                          if (!dropdownOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                            setDropdownOpen(true);
                            return;
                          }
                          if (e.key === "Escape") {
                            setDropdownOpen(false);
                            setActiveOptionIndex(-1);
                          } else if (e.key === "ArrowDown" && clientResults.length > 0) {
                            e.preventDefault();
                            setActiveOptionIndex((prev) =>
                              prev < clientResults.length - 1 ? prev + 1 : 0
                            );
                          } else if (e.key === "ArrowUp" && clientResults.length > 0) {
                            e.preventDefault();
                            setActiveOptionIndex((prev) =>
                              prev > 0 ? prev - 1 : clientResults.length - 1
                            );
                          } else if (
                            e.key === "Enter" &&
                            dropdownOpen &&
                            activeOptionIndex >= 0 &&
                            clientResults[activeOptionIndex]
                          ) {
                            e.preventDefault();
                            handleSelectClient(clientResults[activeOptionIndex]);
                          }
                        }}
                        placeholder="بحث بالاسم أو رقم الهاتف..."
                        className="ps-10 pe-9"
                        autoComplete="off"
                      />
                      {clientQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setClientQuery("");
                            setSelectedClient(null);
                            setActiveOptionIndex(-1);
                            setDropdownOpen(true);
                          }}
                          className="absolute top-1/2 end-2.5 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-taupe-ink transition-colors duration-150 hover:bg-ivory-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                          aria-label="مسح اختيار العميل"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {dropdownOpen && (
                      <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-[10px] border border-[var(--border-strong)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-dropdown)]">
                        {searchingClients ? (
                          <div className="flex items-center gap-2 p-3 text-xs text-taupe-ink" role="status" aria-live="polite">
                            <Loader2 className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
                            <span>جاري البحث...</span>
                          </div>
                        ) : clientResults.length === 0 ? (
                          <div className="space-y-2 p-3 text-center">
                            <p className="text-xs text-taupe-ink">
                              لا توجد نتائج مطابقة لـ &ldquo;{clientQuery}&rdquo;
                            </p>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                setDropdownOpen(false);
                                setNewClientName(clientQuery.trim());
                                setNewClientDialogOpen(true);
                              }}
                            >
                              <UserPlus className="size-3.5" aria-hidden="true" />
                              <span>إضافة عميل جديد</span>
                            </Button>
                          </div>
                        ) : (
                          <ul
                            id="client-search-listbox"
                            role="listbox"
                            aria-label="نتائج البحث عن العملاء"
                            className="space-y-1"
                          >
                            {clientResults.map((c, idx) => (
                              <li key={c.id} role="presentation">
                                <button
                                  id={`client-option-${idx}`}
                                  type="button"
                                  role="option"
                                  aria-selected={
                                    selectedClient?.id === c.id || idx === activeOptionIndex
                                  }
                                  onClick={() => handleSelectClient(c)}
                                  className={cn(
                                    "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-xs transition-colors duration-150 hover:bg-ivory-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
                                    idx === activeOptionIndex && "bg-ivory-soft"
                                  )}
                                >
                                  <span className="font-bold text-espresso">
                                    {c.full_name}
                                  </span>
                                  <span className="font-brand tabular-nums text-taupe-ink bidi-ltr">
                                    {toArabicDigits(c.mobile_number)}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="client-mobile-ro">رقم الهاتف</Label>
                    <Input
                      id="client-mobile-ro"
                      readOnly
                      value={selectedClient?.mobile_number ?? ""}
                      placeholder="يُملأ تلقائياً"
                      dir="ltr"
                      className="text-end"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="client-email-ro">البريد الإلكتروني</Label>
                    <Input
                      id="client-email-ro"
                      readOnly
                      value={selectedClient?.email ?? ""}
                      placeholder="يُملأ تلقائياً"
                      dir="ltr"
                      className="text-end"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="client-dob-ro">تاريخ الميلاد</Label>
                    <Input
                      id="client-dob-ro"
                      readOnly
                      value={selectedClient?.date_of_birth ?? ""}
                      placeholder="يُملأ تلقائياً"
                      dir="ltr"
                      className="text-end"
                    />
                  </div>
                </div>

                {selectedClient?.notes && (
                  <div className="rounded-xl border border-border bg-ivory/60 px-4 py-2.5 text-xs text-espresso">
                    <span className="font-bold text-taupe-ink">
                      ملاحظات ملف العميل:{" "}
                    </span>
                    {selectedClient.notes}
                  </div>
                )}
              </section>

              {/* Section 2: Date, Time & Staff */}
              <section className="space-y-4 border-t border-[var(--border)] pt-5">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  2. تفاصيل الموعد والوقت
                </h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="appt-date">تاريخ الموعد *</Label>
                  <Input
                    id="appt-date"
                    type="date"
                    required
                    value={appointmentDate}
                    onChange={(e) => setAppointmentDate(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="appt-time">وقت الموعد *</Label>
                  <Input
                    id="appt-time"
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="appt-staff">الموظف *</Label>
                  <Select
                    id="appt-staff"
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
                </div>
              </section>

              {/* Live Availability Banner */}
              {staffId && (
                <div
                  className={cn(
                    "flex items-center gap-2.5 rounded-[8px] border px-4 py-2.5 text-xs font-medium",
                    checkingAvailability
                      ? "border-[var(--border)] bg-[var(--surface-secondary)] text-[var(--text-muted)]"
                      : effectiveAvailability.available
                        ? "border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success-ink)]"
                        : "border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[var(--danger-ink)]"
                  )}
                >
                  {checkingAvailability ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      <span>جاري التحقق من توفر الموظف...</span>
                    </>
                  ) : effectiveAvailability.available ? (
                    <>
                      <CheckCircle2 className="size-4 shrink-0 text-emerald-700" />
                      <span>
                        الموظف متاح في هذا الوقت (المدة المقدرة:{" "}
                        {toArabicDigits(totalDurationMinutes)} دقيقة
                        {effectiveAvailability.endTime
                          ? ` • ينتهي الساعة ${toArabicDigits(effectiveAvailability.endTime)}`
                          : ""}
                        )
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="size-4 shrink-0 text-[var(--danger-ink)]" />
                      <span>{toArabicDigits(effectiveAvailability.message ?? "")}</span>
                    </>
                  )}
                </div>
              )}

              {/* Section 3: Multiple Services */}
              <section className="space-y-3 border-t border-[var(--border)] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    3. الخدمات *
                  </h2>
                  <span className="text-xs font-medium tabular-nums text-[var(--text-muted)]">
                    المدة الإجمالية: {toArabicDigits(totalDurationMinutes)} دقيقة
                  </span>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                  <div className="flex-1">
                    <Select
                      value={servicePickerId}
                      onChange={(e) => handleAddService(e.target.value)}
                      aria-label="إضافة خدمة"
                    >
                      <option value="">+ اختيار خدمة لإضافتها للموعد...</option>
                      {activeServices.map((svc) => (
                        <option key={svc.id} value={svc.id}>
                          {svc.name} —{" "}
                          {formatCurrency(
                            svc.default_price,
                            settings.currency_symbol
                          )}{" "}
                          ({toArabicDigits(svc.duration_minutes)} دقيقة)
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                {selectedServices.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      {selectedServices.map((item, idx) => (
                        <Badge
                          key={`${item.service_id ?? "custom"}-${idx}`}
                          variant="default"
                          className="gap-2 py-1.5 pe-2 ps-3"
                        >
                          <span>{item.service_name_snapshot}</span>
                          <span className="font-brand text-[11px] tabular-nums text-taupe-ink">
                            (
                            <CurrencyText
                              amount={item.price_snapshot}
                              symbol={settings.currency_symbol}
                            />{" "}
                            • {toArabicDigits(item.duration_snapshot)} د)
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveService(idx)}
                            className="rounded-md p-0.5 text-bronze hover:bg-white cursor-pointer"
                            aria-label={`إزالة ${item.service_name_snapshot}`}
                          >
                            <X className="size-3.5" />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Section 4: Pricing, Discount & Hair Length */}
              <section className="grid grid-cols-1 gap-4 border-t border-border/70 pt-5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="appt-total-price">
                      السعر ({settings.currency_symbol})
                    </Label>
                    {priceManuallyEdited && selectedServices.length > 0 && (
                      <button
                        type="button"
                        onClick={handleResetPriceToServicesSum}
                        className="text-[11px] font-medium text-[var(--bronze)] hover:underline cursor-pointer"
                      >
                        مجموع الخدمات ({toArabicDigits(summedServicesPrice)})
                      </button>
                    )}
                  </div>
                  <Input
                    id="appt-total-price"
                    type="number"
                    min="0"
                    step="0.5"
                    value={manualTotalPrice}
                    onChange={(e) => {
                      setPriceManuallyEdited(true);
                      setManualTotalPrice(e.target.value);
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="appt-discount">
                    الخصم ({settings.currency_symbol})
                  </Label>
                  <Input
                    id="appt-discount"
                    type="number"
                    min="0"
                    max={effectiveTotalPrice}
                    step="0.5"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>السعر النهائي</Label>
                  <div className="flex min-h-[42px] items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--primary-soft)] px-3.5 text-sm font-semibold text-[var(--bronze)]">
                    <CurrencyText
                      amount={finalPrice}
                      symbol={settings.currency_symbol}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="appt-hair-length">طول الشعر</Label>
                  <Select
                    id="appt-hair-length"
                    value={hairLength}
                    onChange={(e) =>
                      setHairLength(e.target.value as HairLength | "")
                    }
                  >
                    <option value="">غير محدد</option>
                    <option value="short">قصير</option>
                    <option value="medium">متوسط</option>
                    <option value="long">طويل</option>
                    <option value="very_long">طويل جداً</option>
                  </Select>
                </div>
              </section>

              {/* Section 5: Future Plan & Notes */}
              <section className="grid grid-cols-1 gap-4 border-t border-border/70 pt-5">
                <div className="space-y-1.5">
                  <Label htmlFor="appt-future-plan">
                    الخطة المستقبلية (اختياري)
                  </Label>
                  <Input
                    id="appt-future-plan"
                    value={futurePlan}
                    onChange={(e) => setFuturePlan(e.target.value)}
                    placeholder="مثلاً: جلسة علاج بعد 3 أسابيع"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="appt-notes">ملاحظات</Label>
                  <Textarea
                    id="appt-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="إضافة أي ملاحظات تخص الموعد..."
                  />
                </div>
              </section>

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-[8px] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-4 py-3 text-xs font-medium text-[var(--danger-ink)]"
                >
                  {errorMessage}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                  type="submit"
                  disabled={submitting || !effectiveAvailability.available}
                >
                  {submitting && <Loader2 className="size-4 animate-spin" />}
                  <span>{isEditing ? "حفظ التعديلات" : "حفظ الموعد"}</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    navigate(
                      isEditing
                        ? `/appointments/${existingAppointment!.id}`
                        : "/"
                    )
                  }
                >
                  إلغاء
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Inline New Client Modal */}
      <Dialog
        open={newClientDialogOpen}
        onOpenChange={setNewClientDialogOpen}
        title="إضافة عميل جديد"
        description="بعد الحفظ سيتم اختيار العميل وتعبئة بياناته تلقائياً في نموذج الموعد."
      >
        <form onSubmit={handleCreateNewClient} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="new-client-name">الاسم الكامل *</Label>
            <Input
              id="new-client-name"
              required
              value={newClientName}
              onChange={(e) => setNewClientName(e.target.value)}
              placeholder="مثال: سلمى فهد"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="new-client-mobile">رقم الجوال *</Label>
            <Input
              id="new-client-mobile"
              required
              value={newClientMobile}
              onChange={(e) => setNewClientMobile(e.target.value)}
              placeholder="0551234567"
              dir="ltr"
              className="text-end"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="new-client-email">البريد الإلكتروني *</Label>
              <Input
                id="new-client-email"
                type="email"
                required
                value={newClientEmail}
                onChange={(e) => setNewClientEmail(e.target.value)}
                placeholder="client@email.com"
                dir="ltr"
                className="text-end"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-client-dob">تاريخ الميلاد *</Label>
              <Input
                id="new-client-dob"
                type="date"
                required
                min={MIN_BIRTH_DATE}
                max={todayStr}
                value={newClientDob}
                onChange={(e) => setNewClientDob(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="new-client-notes">ملاحظات العميل</Label>
            <Textarea
              id="new-client-notes"
              value={newClientNotes}
              onChange={(e) => setNewClientNotes(e.target.value)}
              placeholder="تفضيلات أو ملاحظات..."
            />
          </div>

          {newClientError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-900"
            >
              {newClientError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setNewClientDialogOpen(false)}
            >
              إلغاء
            </Button>
            <Button type="submit" disabled={savingNewClient}>
              {savingNewClient ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" />
              )}
              <span>حفظ العميل</span>
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
