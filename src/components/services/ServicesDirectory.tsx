import * as React from "react";
import {
  Archive,
  ArchiveRestore,
  Clock,
  Edit,
  Loader2,
  Plus,
  Scissors,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { HoldToConfirmButton } from "@/components/ui/HoldToConfirmButton";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/layout/PageHeader";
import { CurrencyText } from "@/components/ui/CurrencyText";
import { broadcastSalonChange } from "@/hooks/useSalonRealtime";
import { toArabicDigits } from "@/lib/utils";
import type { SalonSettings, Service } from "@/types/database";

export function ServicesDirectory({
  initialServices,
  settings,
}: {
  initialServices: Service[];
  settings: SalonSettings;
}) {
  const [services, setServices] = React.useState<Service[]>(initialServices);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [showArchived, setShowArchived] = React.useState(true);
  const [deleteTarget, setDeleteTarget] = React.useState<Service | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingService, setEditingService] = React.useState<Service | null>(
    null
  );
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [defaultPrice, setDefaultPrice] = React.useState("100");
  const [durationMinutes, setDurationMinutes] = React.useState(
    String(settings.default_duration_minutes)
  );
  const [isActive, setIsActive] = React.useState(true);

  const [saving, setSaving] = React.useState(false);
  const [togglingId, setTogglingId] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);

  const filteredServices = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return services.filter((svc) => {
      if (!showArchived && !svc.is_active) return false;
      if (!q) return true;
      return (
        svc.name.toLowerCase().includes(q) ||
        (svc.description?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [services, searchQuery, showArchived]);

  const reloadServices = async () => {
    const res = await fetch("/api/services", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setServices(data.services ?? []);
    }
  };

  const openCreateModal = () => {
    setEditingService(null);
    setName("");
    setDescription("");
    setDefaultPrice("100");
    setDurationMinutes(String(settings.default_duration_minutes));
    setIsActive(true);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEditModal = (svc: Service) => {
    setEditingService(svc);
    setName(svc.name);
    setDescription(svc.description ?? "");
    setDefaultPrice(String(svc.default_price));
    setDurationMinutes(String(svc.duration_minutes));
    setIsActive(svc.is_active);
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const url = editingService
        ? `/api/services/${editingService.id}`
        : "/api/services";
      const method = editingService ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: description || null,
          default_price: Number(defaultPrice),
          duration_minutes: Number(durationMinutes),
          is_active: isActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error ?? "تعذر حفظ الخدمة.");
        return;
      }

      await reloadServices();
      broadcastSalonChange("services");
      setDialogOpen(false);
    } catch {
      setFormError("تعذر الاتصال بالخادم.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (svc: Service) => {
    setTogglingId(svc.id);
    try {
      const res = await fetch(`/api/services/${svc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !svc.is_active }),
      });
      if (res.ok) {
        await reloadServices();
        broadcastSalonChange("services");
      }
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="الخدمات"
        subtitle="إدارة قائمة الخدمات والأسعار الافتراضية والمدد الزمنية"
        actions={
          <Button type="button" onClick={openCreateModal}>
            <Plus className="size-4" />
            <span>إضافة خدمة</span>
          </Button>
        }
      />

      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-md">
              <Search className="pointer-events-none absolute top-1/2 start-3.5 size-4 -translate-y-1/2 text-taupe-ink" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث عن خدمة..."
                className="ps-10 pe-9"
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
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="size-4 accent-bronze rounded"
              />
              <span>عرض الخدمات المؤرشفة</span>
            </label>
          </div>

          {filteredServices.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--background)]/40 py-12 text-center">
              <Scissors className="size-7 text-[var(--text-muted)]" strokeWidth={1.75} />
              <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                لا توجد خدمات مطابقة
              </p>
            </div>
          ) : (
            <>
              {/* Desktop & Tablet Table */}
              <div className="hidden overflow-x-auto rounded-[10px] border border-[var(--border)] md:block">
                <table className="w-full border-collapse text-start text-sm">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-secondary)]/70">
                    <tr className="text-xs font-medium text-[var(--text-muted)]">
                      <th scope="col" className="px-4 py-3 text-start">
                        الخدمة
                      </th>
                      <th scope="col" className="px-4 py-3 text-start">
                        الوصف
                      </th>
                      <th scope="col" className="px-4 py-3 text-start">
                        السعر الافتراضي
                      </th>
                      <th scope="col" className="px-4 py-3 text-start">
                        المدة
                      </th>
                      <th scope="col" className="px-4 py-3 text-end">
                        الإجراءات
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
                    {filteredServices.map((svc) => (
                      <tr
                        key={svc.id}
                        className="transition-colors duration-150 hover:bg-[var(--background)]/60"
                      >
                        <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                          {svc.name}
                        </td>
                        <td className="max-w-[260px] truncate px-4 py-3 text-xs text-[var(--text-muted)]">
                          {svc.description || "—"}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[var(--bronze)]">
                          <CurrencyText
                            amount={svc.default_price}
                            symbol={settings.currency_symbol}
                          />
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums text-[var(--text-primary)]">
                          {toArabicDigits(svc.duration_minutes)} دقيقة
                        </td>
                        <td className="px-4 py-3 text-end">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(svc)}
                              title="تعديل"
                              aria-label={`تعديل ${svc.name}`}
                              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-[6px] text-stone-500 transition-colors duration-150 hover:bg-[var(--surface-secondary)] hover:text-[var(--bronze)]"
                            >
                              <Edit className="size-4" />
                            </button>
                            <button
                              type="button"
                              disabled={togglingId === svc.id}
                              onClick={() => handleToggleActive(svc)}
                              title={svc.is_active ? "أرشفة الخدمة" : "تفعيل الخدمة"}
                              aria-label={
                                svc.is_active
                                  ? `أرشفة ${svc.name}`
                                  : `تفعيل ${svc.name}`
                              }
                              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-[6px] text-stone-500 transition-colors duration-150 hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
                            >
                              {svc.is_active ? (
                                <Archive className="size-4" />
                              ) : (
                                <ArchiveRestore className="size-4 text-[var(--success-ink)]" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteTarget(svc);
                              }}
                              title="حذف الخدمة"
                              aria-label={`حذف ${svc.name}`}
                              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-[6px] text-stone-500 transition-colors duration-150 hover:bg-[var(--danger-soft)] hover:text-red-600"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="space-y-3 md:hidden">
                {filteredServices.map((svc) => (
                  <div
                    key={svc.id}
                    className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]"
                  >
                    <div className="space-y-1">
                      <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                        {svc.name}
                      </h3>
                      {svc.description && (
                        <p className="text-xs text-[var(--text-muted)]">
                          {svc.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--bronze)]">
                        <CurrencyText
                          amount={svc.default_price}
                          symbol={settings.currency_symbol}
                        />
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums text-[var(--text-muted)]">
                        <Clock className="size-3.5" aria-hidden="true" />
                        {toArabicDigits(svc.duration_minutes)} دقيقة
                      </span>
                    </div>

                    <div className="mt-3 flex items-center gap-2 border-t border-[var(--border)] pt-3">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="flex-1"
                        onClick={() => openEditModal(svc)}
                      >
                        تعديل
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="flex-1"
                        disabled={togglingId === svc.id}
                        onClick={() => handleToggleActive(svc)}
                      >
                        {svc.is_active ? "أرشفة" : "تفعيل"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(svc);
                        }}
                      >
                        <Trash2 className="size-3.5" />
                        <span>حذف</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Delete Service Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        title="تأكيد حذف الخدمة"
        description={
          deleteTarget
            ? `هل أنت متأكد من حذف الخدمة "${deleteTarget.name}"؟`
            : undefined
        }
      >
        <div className="space-y-4">
          {deleteError && (
            <div
              role="alert"
              className="rounded-[8px] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-4 py-3 text-xs font-medium text-[var(--danger-ink)]"
            >
              {deleteError}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <HoldToConfirmButton
              durationMs={5000}
              loading={deleting}
              onConfirm={async () => {
                if (!deleteTarget) return;
                setDeleting(true);
                setDeleteError(null);
                try {
                  const res = await fetch(`/api/services/${deleteTarget.id}`, {
                    method: "DELETE",
                  });
                  const data = await res.json();
                  if (!res.ok) {
                    setDeleteError(data.error ?? "تعذر حذف الخدمة.");
                    return;
                  }
                  setServices((prev) =>
                    prev.filter((s) => s.id !== deleteTarget.id)
                  );
                  broadcastSalonChange("services");
                  setDeleteTarget(null);
                } catch {
                  setDeleteError("حدث خطأ أثناء الاتصال بالخادم.");
                } finally {
                  setDeleting(false);
                }
              }}
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setDeleteTarget(null);
                setDeleteError(null);
              }}
            >
              إلغاء
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Add / Edit Service Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editingService ? "تعديل الخدمة" : "إضافة خدمة جديدة"}
        description="تحتفظ المواعيد التاريخية بأسعارها وأسمائها السابقة حتى عند تعديل الخدمة أو أرشفتها."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="svc-name">اسم الخدمة *</Label>
            <Input
              id="svc-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: قص شعر"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="svc-desc">الوصف</Label>
            <Textarea
              id="svc-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="تفاصيل مختصرة عن الخدمة..."
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="svc-price">
                السعر الافتراضي ({settings.currency_symbol}) *
              </Label>
              <Input
                id="svc-price"
                type="number"
                min="0"
                step="0.5"
                required
                value={defaultPrice}
                onChange={(e) => setDefaultPrice(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="svc-duration">المدة بالدقائق *</Label>
              <Input
                id="svc-duration"
                type="number"
                min="5"
                step="5"
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
              />
            </div>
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
              <span>{editingService ? "حفظ التعديلات" : "إضافة الخدمة"}</span>
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
