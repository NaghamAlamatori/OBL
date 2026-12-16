import * as React from "react";
import { Link, useLocation } from "react-router-dom";
import { CalendarOff, LogOut, Menu, Plus, X } from "lucide-react";
import { MAIN_NAV_ITEMS } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { OliverLogo } from "@/components/brand/OliverLogo";
import { ShellProvider, useShellContext } from "@/components/layout/ShellContext";

function isRouteActive(
  pathname: string,
  href: string,
  matchPrefix?: string
): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  if (matchPrefix) {
    return pathname === href || pathname.startsWith(`${matchPrefix}/`);
  }
  return pathname === href;
}

function SidebarContent({
  onNavigate,
}: {
  onNavigate?: () => void;
}) {
  const { pathname } = useLocation();
  const { staffLegend } = useShellContext();
  const { user, logout } = useAuth();
  const isAdmin = user?.role === "admin";

  const visibleNavItems = isAdmin
    ? MAIN_NAV_ITEMS
    : MAIN_NAV_ITEMS.filter(
        (item) => item.href === "/" || item.href === "/clients"
      );

  const offDaysActive = pathname.startsWith("/off-days");

  return (
    <div className="flex h-full flex-col justify-between gap-4 px-4 py-4">
      <div className="space-y-4">
        <div className="border-b border-[var(--border)] pb-3.5">
          <OliverLogo />
        </div>

        <nav aria-label="التنقل الرئيسي" className="space-y-0.5">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(
              pathname,
              item.href,
              item.matchPrefix
            );
            return (
              <Link
                key={item.href}
                to={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-10 items-center gap-3 rounded-[6px] px-3 py-2 text-[14px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-1",
                  active
                    ? "bg-[var(--primary-soft)]/75 font-semibold text-[var(--bronze)]"
                    : "font-normal text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]/75"
                )}
              >
                {active && (
                  <span
                    className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-[var(--primary)]"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  aria-hidden="true"
                  strokeWidth={1.75}
                  className={cn(
                    "size-[17px] shrink-0",
                    active ? "text-[var(--bronze)]" : "text-[var(--text-muted)]"
                  )}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {isAdmin && (
            <Link
              to="/off-days/new"
              onClick={onNavigate}
              aria-current={offDaysActive ? "page" : undefined}
              className={cn(
                "relative flex min-h-10 items-center gap-3 rounded-[6px] px-3 py-2 text-[14px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-1",
                offDaysActive
                  ? "bg-[var(--primary-soft)]/75 font-semibold text-[var(--bronze)]"
                  : "font-normal text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]/75"
              )}
            >
              {offDaysActive && (
                <span
                  className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-[var(--primary)]"
                  aria-hidden="true"
                />
              )}
              <CalendarOff
                aria-hidden="true"
                strokeWidth={1.75}
                className={cn(
                  "size-[17px] shrink-0",
                  offDaysActive ? "text-[var(--bronze)]" : "text-[var(--text-muted)]"
                )}
              />
              <span>إضافة يوم عطلة</span>
            </Link>
          )}
        </nav>
      </div>

      <div className="space-y-3">
        {isAdmin && staffLegend.length > 0 && (
          <div className="border-t border-[var(--border)] pt-3.5">
            <div className="mb-2 flex items-center justify-between gap-2 px-1">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                الموظفون
              </p>
              <Link
                to="/staff"
                onClick={onNavigate}
                className="text-[11px] font-medium text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--bronze)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] rounded-[4px]"
              >
                عرض الكل
              </Link>
            </div>
            <ul className="space-y-0.5">
              {staffLegend
                .filter((s) => s.is_active)
                .map((member) => (
                  <li key={member.id}>
                    <Link
                      to={`/staff/${member.id}`}
                      onClick={onNavigate}
                      className="flex items-center justify-between gap-2.5 rounded-[6px] px-2 py-1.5 text-xs text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-secondary)]/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                    >
                      <span className="truncate">{member.full_name}</span>
                      <span
                        className="size-2.5 shrink-0 rounded-full border border-black/10"
                        style={{ backgroundColor: member.calendar_color }}
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
            </ul>
          </div>
        )}

        <div className="border-t border-[var(--border)] pt-3">
          <div className="mb-2 flex items-center justify-between px-1 text-xs">
            <span className="font-medium text-[var(--text-muted)]">الحساب</span>
            <span className="font-semibold text-[var(--bronze)]">
              {user?.displayName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              void logout();
            }}
            className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-[6px] px-3 py-1.5 text-xs font-medium text-[var(--danger-ink)] transition-colors duration-150 hover:bg-[var(--danger-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
          >
            <LogOut className="size-4 shrink-0" aria-hidden="true" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function AppShellInner({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const [drawerPath, setDrawerPath] = React.useState<string | null>(null);
  const drawerOpen = drawerPath === pathname;
  const openDrawer = () => setDrawerPath(pathname);
  const closeDrawer = React.useCallback(() => setDrawerPath(null), []);
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!drawerOpen) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDrawer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, closeDrawer]);

  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const mobileQuickItems = isAdmin
    ? MAIN_NAV_ITEMS.slice(0, 3) // التقويم، العملاء، الموظفون
    : MAIN_NAV_ITEMS.slice(0, 2); // التقويم، العملاء

  return (
    <div className="min-h-dvh bg-[var(--background)] text-[var(--text-primary)]">
      {/* Tablet & Mobile Top Header (< 1024px) */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 lg:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={openDrawer}
            className="flex size-11 cursor-pointer items-center justify-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            aria-label="فتح القائمة"
            aria-expanded={drawerOpen}
            aria-controls="oliver-mobile-drawer"
          >
            <Menu className="size-5" aria-hidden="true" />
          </button>
          <OliverLogo compact />
        </div>

        <Link
          to="/appointments/new"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] bg-[var(--primary-hover)] px-3.5 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-[var(--bronze)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>موعد جديد</span>
        </Link>
      </header>

      {/* Slide-over Navigation Drawer for Tablet & Mobile (opens from inline-start = RIGHT in RTL) */}
      {drawerOpen && (
        <div
          id="oliver-mobile-drawer"
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="قائمة التنقل"
        >
          <button
            type="button"
            tabIndex={-1}
            aria-label="إغلاق القائمة"
            className="fixed inset-0 cursor-pointer bg-[var(--text-primary)]/40"
            onClick={closeDrawer}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-e border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-modal)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
              <span className="text-xs font-semibold text-[var(--text-muted)]">
                القائمة الرئيسية
              </span>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeDrawer}
                className="flex size-10 cursor-pointer items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                aria-label="إغلاق القائمة"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <SidebarContent onNavigate={closeDrawer} />
            </div>
          </aside>
        </div>
      )}

      {/* Desktop + Main Layout */}
      <div className="mx-auto flex min-h-dvh max-w-[1600px] items-stretch">
        {/* Desktop Right Sidebar (>= 1024px) — integrated surface, subtle border */}
        <aside className="hidden w-[244px] shrink-0 border-e border-[var(--border)] bg-[var(--surface)] lg:block">
          <div className="sticky top-0 h-dvh overflow-y-auto">
            <SidebarContent />
          </div>
        </aside>

        {/* Main Workspace Content (Left side in RTL) */}
        <main className="min-w-0 flex-1 px-4 py-5 pb-24 md:px-6 md:py-6 md:pb-8 lg:px-8 lg:py-6">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (< 768px) */}
      <nav
        aria-label="التنقل السريع للجوال"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)] md:hidden"
      >
        <div className="grid grid-cols-5 items-center gap-1 px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
          {mobileQuickItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(pathname, item.href, item.matchPrefix);
            return (
              <Link
                key={item.href}
                to={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-[8px] px-1 py-1 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
                  active
                    ? "bg-[var(--primary-soft)] font-semibold text-[var(--bronze)]"
                    : "text-[var(--text-muted)]"
                )}
              >
                <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{item.shortLabel}</span>
              </Link>
            );
          })}

          <Link
            to="/appointments/new"
            aria-current={pathname === "/appointments/new" ? "page" : undefined}
            className={cn(
              "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-[8px] px-1 py-1 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
              pathname === "/appointments/new"
                ? "bg-[var(--primary-hover)] text-white"
                : "bg-[var(--primary-soft)] text-[var(--bronze)]"
            )}
          >
            <Plus className="size-[18px]" strokeWidth={1.9} aria-hidden="true" />
            <span className="truncate">موعد</span>
          </Link>

          <button
            type="button"
            onClick={openDrawer}
            aria-expanded={drawerOpen}
            aria-controls="oliver-mobile-drawer"
            className="flex min-h-11 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[8px] px-1 py-1 text-[11px] font-medium text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
          >
            <Menu className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">المزيد</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <ShellProvider>
      <AppShellInner>{children}</AppShellInner>
    </ShellProvider>
  );
}
