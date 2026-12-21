import * as React from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Eye,
  Loader2,
  Mail,
  Phone,
  Plus,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/layout/PageHeader";
import { broadcastSalonChange, useSalonRealtime } from "@/hooks/useSalonRealtime";
import {
  getTodayIsoDate,
  MIN_BIRTH_DATE,
  toArabicDigits,
  validateBirthDate,
} from "@/lib/utils";
import type { ClientWithSummary } from "@/lib/db/repositories/clients";

interface ClientsDirectoryProps {
  initialClients: ClientWithSummary[];
}

export function ClientsDirectory({ initialClients }: ClientsDirectoryProps) {
  const [clients, setClients] =
    React.useState<ClientWithSummary[]>(initialClients);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [includeArchived, setIncludeArchived] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // Add client modal state
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [fullName, setFullName] = React.useState("");
  const [mobileNumber, setMobileNumber] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [dateOfBirth, setDateOfBirth] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const maxBirthDate = React.useMemo(() => getTodayIsoDate(), []);

  const loadClients = React.useCallback(
    async (q: string, archived: boolean) => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set("q", q.trim());
        if (archived) params.set("includeArchived", "true");
        const res = await fetch(`/api/clients?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMessage(data.error ?? "تعذر تحميل قائمة العملاء.");
          return;
        }
        setClients(data.clients ?? []);
      } catch {
        setErrorMessage("حدث خطأ أثناء تحميل بيانات العملاء.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const isFirstRender = React.useRef(true);
  React.useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void loadClients(searchQuery, includeArchived);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, includeArchived, loadClients]);

  useSalonRealtime(() => {
    void loadClients(searchQuery, includeArchived);
  });

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!email.trim()) {
      setFormError("البريد الإلكتروني مطلوب.");
      return;
    }
    if (!dateOfBirth.trim()) {
      setFormError("تاريخ الميلاد مطلوب.");
      return;
    }
    const dobError = validateBirthDate(dateOfBirth, maxBirthDate);
    if (dobError) {
      setFormError(dobError);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/clients", {
        method: "POST",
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
        setFormError(data.error ?? "تعذر إضافة العميل.");
        return;
      }

      broadcastSalonChange("clients");
      setDialogOpen(false);
      setFullName("");
      setMobileNumber("");
      setEmail("");
      setDateOfBirth("");
      setNotes("");
      await loadClients(searchQuery, includeArchived);
    } catch {
      setFormError("تعذر الاتصال بالخادم.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="العملاء"
        subtitle="دليل العملاء وسجل الزيارات والبحث الفوري"
        actions={
          <Button
            type="button"
            onClick={() => {
              setFormError(null);
              setDialogOpen(true);
            }}
          >
            <UserPlus className="size-4" />
            <span>إضافة عميل</span>
          </Button>
        }
      />

      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          {/* Search & Filter Bar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-md">
              <Search className="pointer-events-none absolute top-1/2 start-3.5 size-4 -translate-y-1/2 text-taupe-ink" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالاسم أو رقم الهاتف أو البريد..."
                className="ps-10 pe-9"
                aria-label="بحث في العملاء"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute top-1/2 end-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-taupe-ink hover:bg-ivory-soft cursor-pointer"
                  aria-label="مسح البحث"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <label className="inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-taupe-ink cursor-pointer">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
                className="size-4 accent-bronze rounded"
              />
              <span>عرض العملاء المؤرشفين</span>
            </label>
          </div>

          {/* Loading / Error / Empty */}
          {loading && (
            <div className="flex items-center gap-2 rounded-xl bg-ivory-soft px-4 py-3 text-xs font-medium text-taupe-ink">
              <Loader2 className="size-4 animate-spin text-gold" />
              <span>جاري تحديث قائمة العملاء...</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-900"
            >
              <AlertCircle className="size-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {!loading && !errorMessage && clients.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--background)]/40 px-4 py-12 text-center">
              <Users className="size-7 text-[var(--text-muted)]" strokeWidth={1.75} />
              <div className="space-y-1">
                <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                  لا يوجد عملاء مطابقون
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {searchQuery
                    ? "يمكن تجربة البحث باسم أو رقم هاتف آخر، أو إضافة عميل جديد."
                    : "البدء بإضافة أول عميل إلى دليل الصالون."}
                </p>
              </div>
              <Button type="button" size="sm" onClick={() => setDialogOpen(true)}>
                <Plus className="size-4" />
                <span>إضافة عميل</span>
              </Button>
            </div>
          ) : (
            <>
              {/* Desktop & Tablet Table (>= 768px) */}
              <div className="hidden overflow-x-auto rounded-[10px] border border-[var(--border)] md:block">
                <table className="w-full border-collapse text-start text-sm">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-secondary)]/70">
                    <tr className="text-xs font-medium text-[var(--text-muted)]">
                      <th scope="col" className="px-4 py-3 text-start">
                        الاسم
                      </th>
                      <th scope="col" className="px-4 py-3 text-start">
                        رقم الهاتف
                      </th>
                      <th scope="col" className="px-4 py-3 text-start">
                        البريد الإلكتروني
                      </th>
                      <th scope="col" className="px-4 py-3 text-start">
                        تاريخ الميلاد
                      </th>
                      <th scope="col" className="px-4 py-3 text-start">
                        آخر زيارة
                      </th>
                      <th scope="col" className="px-4 py-3 text-start">
                        ملاحظات
                      </th>
                      <th scope="col" className="px-4 py-3 text-end">
                        الملف
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
                    {clients.map((client) => (
                      <tr
                        key={client.id}
                        className="transition-colors duration-150 hover:bg-[var(--background)]/60"
                      >
                        <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                          <div className="flex items-center gap-2">
                            <Link
                              to={`/clients/${client.id}`}
                              className="transition-colors hover:text-[var(--bronze)] hover:underline"
                            >
                              {client.full_name}
                            </Link>
                            {client.is_archived && (
                              <Badge variant="neutral">مؤرشف</Badge>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[var(--text-primary)]">
                          <span className="bidi-ltr">
                            {toArabicDigits(client.mobile_number)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                          {client.email ? (
                            <span className="bidi-ltr">{client.email}</span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums text-[var(--text-primary)]">
                          {client.date_of_birth ? (
                            <span className="bidi-ltr">
                              {toArabicDigits(client.date_of_birth)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums text-[var(--text-primary)]">
                          {client.last_visit ? (
                            <span className="bidi-ltr">
                              {toArabicDigits(client.last_visit)}
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">لا توجد زيارات</span>
                          )}
                        </td>
                        <td className="max-w-[200px] truncate px-4 py-3 text-xs text-[var(--text-muted)]">
                          {client.notes || "—"}
                        </td>
                        <td className="px-4 py-3 text-end">
                          <Link
                            to={`/clients/${client.id}`}
                            title="عرض الملف"
                            aria-label={`عرض ملف ${client.full_name}`}
                            className="inline-flex size-8 items-center justify-center rounded-[6px] text-stone-500 transition-colors duration-150 hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                          >
                            <Eye className="size-4" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards (< 768px) */}
              <div className="space-y-3 md:hidden">
                {clients.map((client) => (
                  <Link
                    key={client.id}
                    to={`/clients/${client.id}`}
                    className="block rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)] transition-colors duration-150 hover:bg-[var(--background)]/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                            {client.full_name}
                          </h3>
                          {client.is_archived && (
                            <Badge variant="neutral">مؤرشف</Badge>
                          )}
                        </div>
                        <p className="flex items-center gap-1.5 text-xs tabular-nums text-[var(--text-primary)]">
                          <Phone className="size-3.5 text-[var(--primary)]" aria-hidden="true" />
                          <span className="bidi-ltr">
                            {toArabicDigits(client.mobile_number)}
                          </span>
                        </p>
                        {client.email && (
                          <p className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                            <Mail className="size-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                            <span className="bidi-ltr">{client.email}</span>
                          </p>
                        )}
                      </div>
                      <Badge variant="default" className="tabular-nums">
                        {toArabicDigits(client.total_appointments)} مواعيد
                      </Badge>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5 text-[11px] text-[var(--text-muted)]">
                      <span>
                        آخر زيارة:{" "}
                        <span className="font-medium text-[var(--text-primary)] bidi-ltr">
                          {client.last_visit ? toArabicDigits(client.last_visit) : "—"}
                        </span>
                      </span>
                      {client.date_of_birth && (
                        <span>
                          الميلاد:{" "}
                          <span className="bidi-ltr">
                            {toArabicDigits(client.date_of_birth)}
                          </span>
                        </span>
                      )}
                    </div>
                    {client.notes && (
                      <p className="mt-2 truncate rounded-[6px] bg-[var(--surface-secondary)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)]">
                        {client.notes}
                      </p>
                    )}
                  </Link>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Add Client Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="إضافة عميل جديد"
        description="يمنع النظام تسجيل رقم جوال مكرر لتفادي ازدواج ملفات العملاء."
      >
        <form onSubmit={handleCreateClient} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="dir-client-name">الاسم الكامل *</Label>
            <Input
              id="dir-client-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="مثال: ليان أحمد"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="dir-client-mobile">رقم الجوال *</Label>
            <Input
              id="dir-client-mobile"
              required
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value)}
              placeholder="0551234567"
              dir="ltr"
              className="text-end"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="dir-client-email">البريد الإلكتروني *</Label>
              <Input
                id="dir-client-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="client@email.com"
                dir="ltr"
                className="text-end"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dir-client-dob">تاريخ الميلاد *</Label>
              <Input
                id="dir-client-dob"
                type="date"
                required
                min={MIN_BIRTH_DATE}
                max={maxBirthDate}
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="dir-client-notes">ملاحظات</Label>
            <Textarea
              id="dir-client-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="تفضيلات أو ملاحظات خاصة..."
            />
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-900"
            >
              {formError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDialogOpen(false)}
            >
              إلغاء
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              <span>حفظ العميل</span>
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
