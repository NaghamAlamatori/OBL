import * as React from "react";
import { Eye, EyeOff, KeyRound, Loader2, Lock, User } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { OliverLogo } from "@/components/brand/OliverLogo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [requires2fa, setRequires2fa] = React.useState(false);
  const [totpCode, setTotpCode] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    const result = await login(
      username,
      password,
      requires2fa ? totpCode : undefined
    );
    if (result.requires2fa) {
      setRequires2fa(true);
    } else if (!result.ok) {
      setErrorMessage(result.error ?? "اسم المستخدم أو كلمة المرور غير صحيحة.");
    }
    setSubmitting(false);
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--background)] px-4 py-8">
      <Card className="w-full max-w-md border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-modal)]">
        <CardContent className="space-y-6 p-6 sm:p-8">
          <div className="border-b border-[var(--border)] pb-5 text-center">
            <OliverLogo />
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              تسجيل الدخول إلى نظام إدارة الصالون
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-username">اسم المستخدم</Label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute top-1/2 start-3.5 size-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <Input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin / reception"
                  className="ps-10"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-password">كلمة المرور</Label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute top-1/2 start-3.5 size-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <Input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="ps-10 pe-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute top-1/2 end-2.5 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                  aria-label={
                    showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"
                  }
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {requires2fa && (
              <div className="space-y-1.5">
                <Label htmlFor="login-totp">رمز التحقق الثنائي (2FA)</Label>
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute top-1/2 start-3.5 size-4 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <Input
                    id="login-totp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    className="ps-10 tracking-widest"
                  />
                </div>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-[8px] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-4 py-2.5 text-xs font-medium text-[var(--danger-ink)]"
              >
                {errorMessage}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting && (
                <Loader2 className="size-4 motion-safe:animate-spin" />
              )}
              <span>دخول</span>
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
