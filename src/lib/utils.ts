import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function toArabicDigits(value: string | number): string {
  return String(value).replace(/[٠-٩]/g, (d) =>
    String("٠١٢٣٤٥٦٧٨٩".indexOf(d))
  );
}

export function formatNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-US").format(safe);
}

export function formatCurrency(
  amount: number,
  currencySymbol = "ل.س"
): string {
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `${formatted} ${currencySymbol}`;
}

export function normalizePhoneDigits(phone: string): string {
  return phone
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/\D/g, "");
}

export const MIN_BIRTH_DATE = "1900-01-01";

export function getTodayIsoDate(timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat(
      "en-CA",
      timeZone ? { timeZone } : undefined
    ).format(new Date());
  } catch {
    return new Intl.DateTimeFormat("en-CA").format(new Date());
  }
}

export function validateBirthDate(
  value: string,
  maxDate = getTodayIsoDate()
): string | null {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return "تاريخ الميلاد غير صالح (يجب إدخال سنة من ٤ أرقام).";
  }

  const [year, month, day] = trimmed.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return "تاريخ الميلاد غير صالح.";
  }

  if (trimmed < MIN_BIRTH_DATE) {
    return "تاريخ الميلاد يجب أن يكون عام ١٩٠٠ أو أحدث.";
  }

  if (trimmed > maxDate) {
    return "تاريخ الميلاد لا يمكن أن يكون في المستقبل.";
  }

  return null;
}
