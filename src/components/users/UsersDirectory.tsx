import * as React from "react";
import {
  Edit,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { HoldToConfirmButton } from "@/components/ui/HoldToConfirmButton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/layout/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { broadcastSalonChange, useSalonRealtime } from "@/hooks/useSalonRealtime";
import { cn, toArabicDigits } from "@/lib/utils";
import type { AppUser, UserRole } from "@/types/database";

const ROLE_META: Record<
  UserRole,
  { label: string; description: string; variant: "gold" | "default" }
> = {
  admin: {
    label: "مدير النظام",
    description: "صلاحيات كاملة لإدارة النظام والمستخدمين",
    variant: "gold",
  },
  reception: {
    label: "الاستقبال",
    description: "حجز المواعيد وإضافة العملاء فقط",
    variant: "default",
  },
};

export function UsersDirectory({ initialUsers }: { initialUsers: AppUser[] }) {
  const { user: currentUser, refreshUser } = useAuth();
  const [users, setUsers] = React.useState<AppUser[]>(initialUsers);

  // Create / Edit modal state
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<AppUser | null>(null);
  const [displayName, setDisplayName] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [role, setRole] = React.useState<UserRole>("reception");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [isActive, setIsActive] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  // Change password modal state
  const [passwordTarget, setPasswordTarget] = React.useState<AppUser | null>(
    null
  );
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmNewPassword, setConfirmNewPassword] = React.useState("");
  const [showNewPassword, setShowNewPassword] = React.useState(false);
  const [savingPassword, setSavingPassword] = React.useState(false);
  const [passwordError, setPasswordError] = React.useState<string | null>(null);

  // Toggle / Delete state
  const [togglingId, setTogglingId] = React.useState<string | null>(null);
  const [statusError, setStatusError] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<AppUser | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  const reloadUsers = React.useCallback(async () => {
    try {
      const res = await fetch("/api/users", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users ?? []);
      }
    } catch {
      // Ignore transient refresh error
    }
  }, []);

  useSalonRealtime(() => {
    void reloadUsers();
  });

  const openCreateModal = () => {
    setEditingUser(null);
    setDisplayName("");
    setUsername("");
    setRole("reception");
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setIsActive(true);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (account: AppUser) => {
    setEditingUser(account);
    setDisplayName(account.display_name);
    setUsername(account.username);
    setRole(account.role);
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setIsActive(account.is_active);
    setFormError(null);
    setFormOpen(true);
  };

  const openPasswordModal = (account: AppUser) => {
    setPasswordTarget(account);
    setNewPassword("");
    setConfirmNewPassword("");
    setShowNewPassword(false);
    setPasswordError(null);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!editingUser && password.length < 6) {
      setFormError("كلمة المرور يجب أن تكون ٦ أحرف على الأقل.");
      return;
    }
    if (!editingUser && password !== confirmPassword) {
      setFormError("كلمتا المرور غير متطابقتين.");
      return;
    }

    setSaving(true);
    try {
      const isSelfEdit =
        editingUser !== null && currentUser?.username === editingUser.username;
      const url = editingUser ? `/api/users/${editingUser.id}` : "/api/users";
      const method = editingUser ? "PATCH" : "POST";

      const payload = editingUser
        ? {
            display_name: displayName,
            username,
            role,
            is_active: isActive,
          }
        : {
            display_name: displayName,
            username,
            role,
            password,
            is_active: isActive,
          };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error ?? "تعذر حفظ بيانات المستخدم.");
        return;
      }

      await reloadUsers();
      if (isSelfEdit) {
        await refreshUser();
      }
      broadcastSalonChange("users");
      setFormOpen(false);
    } catch {
      setFormError("تعذر الاتصال بالخادم.");
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordTarget) return;
    setPasswordError(null);

    if (newPassword.length < 6) {
      setPasswordError("كلمة المرور الجديدة يجب أن تكون ٦ أحرف على الأقل.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError("كلمتا المرور غير متطابقتين.");
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch(`/api/users/${passwordTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPasswordError(data.error ?? "تعذر تغيير كلمة المرور.");
        return;
      }
      setPasswordTarget(null);
      broadcastSalonChange("users");
    } catch {
      setPasswordError("تعذر الاتصال بالخادم.");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleToggleActive = async (account: AppUser) => {
    setStatusError(null);
    setTogglingId(account.id);
    try {
      const res = await fetch(`/api/users/${account.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !account.is_active }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusError(data.error ?? "تعذر تغيير حالة الحساب.");
        return;
      }
      await reloadUsers();
      broadcastSalonChange("users");
    } catch {
      setStatusError("تعذر الاتصال بالخادم.");
    } finally {
      setTogglingId(null);
    }
  };

  const activeCount = users.filter((u) => u.is_active).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="إدارة المستخدمين"
        subtitle="إضافة حسابات تسجيل الدخول، تعيين الصلاحيات، وتغيير كلمات المرور"
        actions={
          <Button type="button" onClick={openCreateModal}>
            <UserPlus className="size-4" />
            <span>إضافة مستخدم</span>
          </Button>
        }
      />

      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Shield className="size-4 text-[var(--bronze)]" aria-hidden="true" />
              <span>
                إجمالي الحسابات: {toArabicDigits(users.length)} • النشطة:{" "}
                {toArabicDigits(activeCount)}
              </span>
            </span>
          </div>

          {statusError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-900"
            >
              {statusError}
            </div>
          )}

          {users.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--background)]/40 px-4 py-12 text-center">
              <Users className="size-7 text-[var(--text-muted)]" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                لا توجد حسابات مستخدمين مسجلة
              </p>
              <Button type="button" size="sm" onClick={openCreateModal}>
                <UserPlus className="size-4" />
                <span>إضافة مستخدم</span>
              </Button>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto rounded-[10px] border border-[var(--border)] md:block">
                <table className="w-full border-collapse text-start text-sm">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-secondary)]/70">
                    <tr className="text-xs font-medium text-[var(--text-muted)]">
                      <th scope="col" className="px-4 py-3 text-start">
                        الاسم المعروض
                      </th>
                      <th scope="col" className="px-4 py-3 text-start">
                        اسم المستخدم
                      </th>
                      <th scope="col" className="px-4 py-3 text-start">
                        الصلاحية
                      </th>
                      <th scope="col" className="px-4 py-3 text-start">
                        الحالة
                      </th>
                      <th scope="col" className="px-4 py-3 text-end">
                        إجراءات
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
                    {users.map((account) => {
                      const isSelf = currentUser?.username === account.username;
                      const roleMeta = ROLE_META[account.role];
                      return (
                        <tr
                          key={account.id}
                          className="transition-colors duration-150 hover:bg-[var(--background)]/60"
                        >
                          <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                            <div className="flex items-center gap-2">
                              <span>{account.display_name}</span>
                              {isSelf && <Badge variant="neutral">أنت</Badge>}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[var(--text-primary)]">
                            <span className="bidi-ltr">{account.username}</span>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={roleMeta.variant}>
                              {roleMeta.label}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={account.is_active}
                                disabled={togglingId === account.id || isSelf}
                                onClick={() => handleToggleActive(account)}
                                title={
                                  isSelf
                                    ? "لا يمكن تعطيل حسابك الحالي"
                                    : account.is_active
                                      ? "انقر لتعطيل الحساب"
                                      : "انقر لتفعيل الحساب"
                                }
                                aria-label={
                                  account.is_active
                                    ? `تعطيل ${account.username}`
                                    : `تفعيل ${account.username}`
                                }
                                className={cn(
                                  "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50",
                                  account.is_active
                                    ? "border-[var(--success)] bg-[var(--success)]"
                                    : "border-[var(--border-strong)] bg-[var(--surface-secondary)]"
                                )}
                              >
                                <span
                                  className={cn(
                                    "pointer-events-none inline-block size-4 rounded-full bg-white shadow-xs transition-transform duration-150",
                                    account.is_active
                                      ? "-translate-x-6"
                                      : "-translate-x-1"
                                  )}
                                />
                              </button>
                              <span
                                className={cn(
                                  "text-xs font-medium",
                                  account.is_active
                                    ? "text-[var(--success-ink)]"
                                    : "text-[var(--text-muted)]"
                                )}
                              >
                                {account.is_active ? "نشط" : "معطّل"}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-end">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openPasswordModal(account)}
                                title="تغيير كلمة المرور"
                                aria-label={`تغيير كلمة مرور ${account.username}`}
                                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-[6px] text-stone-500 transition-colors duration-150 hover:bg-[var(--surface-secondary)] hover:text-[var(--bronze)]"
                              >
                                <KeyRound className="size-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(account)}
                                title="تعديل"
                                aria-label={`تعديل ${account.username}`}
                                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-[6px] text-stone-500 transition-colors duration-150 hover:bg-[var(--surface-secondary)] hover:text-[var(--bronze)]"
                              >
                                <Edit className="size-4" />
                              </button>
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget(account);
                                }}
                                title={
                                  isSelf
                                    ? "لا يمكن حذف حسابك الحالي"
                                    : "حذف المستخدم"
                                }
                                aria-label={`حذف ${account.username}`}
                                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-[6px] text-stone-500 transition-colors duration-150 hover:bg-[var(--danger-soft)] hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Trash2 className="size-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="space-y-3 md:hidden">
                {users.map((account) => {
                  const isSelf = currentUser?.username === account.username;
                  const roleMeta = ROLE_META[account.role];
                  return (
                    <div
                      key={account.id}
                      className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                              {account.display_name}
                            </h3>
                            {isSelf && <Badge variant="neutral">أنت</Badge>}
                          </div>
                          <p className="font-mono text-xs text-[var(--text-muted)]">
                            <span className="bidi-ltr">{account.username}</span>
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1.5">
                          <Badge variant={roleMeta.variant}>
                            {roleMeta.label}
                          </Badge>
                          <Badge
                            variant={account.is_active ? "success" : "neutral"}
                          >
                            {account.is_active ? "نشط" : "معطّل"}
                          </Badge>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openPasswordModal(account)}
                        >
                          <KeyRound className="size-3.5" />
                          <span>كلمة المرور</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => openEditModal(account)}
                        >
                          <Edit className="size-3.5" />
                          <span>تعديل</span>
                        </Button>
                        {!isSelf && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={togglingId === account.id}
                              onClick={() => handleToggleActive(account)}
                            >
                              {account.is_active ? "تعطيل" : "تفعيل"}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteTarget(account);
                              }}
                            >
                              <Trash2 className="size-3.5" />
                              <span>حذف</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit User Dialog */}
      <Dialog
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editingUser ? "تعديل بيانات المستخدم" : "إضافة مستخدم جديد"}
        description={
          editingUser
            ? "تحديث الاسم المعروض أو الصلاحية أو حالة تفعيل الحساب."
            : "إنشاء حساب دخول جديد وتحديد صلاحياته في النظام."
        }
      >
        <form onSubmit={handleSubmitForm} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="user-display-name">الاسم المعروض *</Label>
            <Input
              id="user-display-name"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="مثال: الاستقبال - الفترة المسائية"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="user-username">اسم المستخدم *</Label>
              <Input
                id="user-username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="reception2"
                dir="ltr"
                className="text-end"
                autoComplete="off"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="user-role">الدور والصلاحية *</Label>
              <Select
                id="user-role"
                value={role}
                disabled={
                  editingUser !== null &&
                  currentUser?.username === editingUser.username
                }
                onChange={(e) => setRole(e.target.value as UserRole)}
              >
                <option value="reception">الاستقبال (إضافة وحجز فقط)</option>
                <option value="admin">مدير النظام (صلاحيات كاملة)</option>
              </Select>
            </div>
          </div>

          {!editingUser && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="user-password">كلمة المرور *</Label>
                <div className="relative">
                  <Input
                    id="user-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="pe-10"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute top-1/2 end-2.5 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                    aria-label={
                      showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"
                    }
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="user-confirm-password">تأكيد كلمة المرور *</Label>
                <Input
                  id="user-confirm-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••"
                  autoComplete="new-password"
                />
              </div>
            </div>
          )}

          <label className="inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-espresso cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              disabled={
                editingUser !== null &&
                currentUser?.username === editingUser.username
              }
              onChange={(e) => setIsActive(e.target.checked)}
              className="size-4 accent-bronze rounded"
            />
            <span>الحساب نشط ويمكنه تسجيل الدخول</span>
          </label>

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
              onClick={() => setFormOpen(false)}
            >
              إلغاء
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              <span>{editingUser ? "حفظ التعديلات" : "إنشاء الحساب"}</span>
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Change Password Dialog */}
      <Dialog
        open={Boolean(passwordTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setPasswordTarget(null);
            setPasswordError(null);
          }
        }}
        title="تغيير كلمة المرور"
        description={
          passwordTarget
            ? `تعيين كلمة مرور جديدة للحساب "${passwordTarget.display_name}" (${passwordTarget.username}).`
            : undefined
        }
      >
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reset-new-password">كلمة المرور الجديدة *</Label>
            <div className="relative">
              <Input
                id="reset-new-password"
                type={showNewPassword ? "text" : "password"}
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="٦ أحرف على الأقل"
                className="pe-10"
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                className="absolute top-1/2 end-2.5 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                aria-label={
                  showNewPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"
                }
              >
                {showNewPassword ? (
                  <EyeOff className="size-4" />
                ) : (
                  <Eye className="size-4" />
                )}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reset-confirm-password">
              تأكيد كلمة المرور الجديدة *
            </Label>
            <Input
              id="reset-confirm-password"
              type={showNewPassword ? "text" : "password"}
              required
              minLength={6}
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="أعد إدخال كلمة المرور"
              autoComplete="new-password"
            />
          </div>

          {passwordError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-900"
            >
              {passwordError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPasswordTarget(null)}
            >
              إلغاء
            </Button>
            <Button type="submit" disabled={savingPassword}>
              {savingPassword && <Loader2 className="size-4 animate-spin" />}
              <span>تحديث كلمة المرور</span>
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Delete User Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        title="تأكيد حذف المستخدم"
        description={
          deleteTarget
            ? `هل أنت متأكد من حذف حساب "${deleteTarget.display_name}" (${deleteTarget.username})؟ لن يتمكن من تسجيل الدخول بعد الحذف.`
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
              durationMs={3000}
              label="اضغط مطولاً للتأكيد (3 ثوانٍ)"
              loading={deleting}
              onConfirm={async () => {
                if (!deleteTarget) return;
                setDeleting(true);
                setDeleteError(null);
                try {
                  const res = await fetch(`/api/users/${deleteTarget.id}`, {
                    method: "DELETE",
                  });
                  const data = await res.json();
                  if (!res.ok) {
                    setDeleteError(data.error ?? "تعذر حذف المستخدم.");
                    return;
                  }
                  await reloadUsers();
                  broadcastSalonChange("users");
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
    </div>
  );
}
