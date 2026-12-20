import * as React from "react";
import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: BreadcrumbItem[];
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  subtitle,
  breadcrumbs,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        "mb-6 flex flex-col gap-3 border-b border-[var(--border)] pb-4 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="space-y-1">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav
            aria-label="مسار التنقل"
            className="mb-1 flex flex-wrap items-center gap-1 text-xs text-[var(--text-muted)]"
          >
            {breadcrumbs.map((item, idx) => (
              <React.Fragment key={`${item.label}-${idx}`}>
                {idx > 0 && (
                  <ChevronLeft
                    className="size-3.5 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                )}
                {item.href ? (
                  <Link
                    to={item.href}
                    className="transition-colors duration-150 hover:text-[var(--bronze)]"
                  >
                    {item.label}
                  </Link>
                ) : (
                  <span className="font-medium text-[var(--text-primary)]">
                    {item.label}
                  </span>
                )}
              </React.Fragment>
            ))}
          </nav>
        )}
        <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] sm:text-[26px]">
          {title}
        </h1>
        {subtitle && (
          <p className="text-[13px] text-[var(--text-muted)]">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}
