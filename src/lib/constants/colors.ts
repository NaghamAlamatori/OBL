export const DEFAULT_STAFF_PASTEL_COLOR = "#8FA8BD";

export const STAFF_CALENDAR_COLOR_PRESETS = [
  { name: "أزرق هادئ", hex: "#8FA8BD" },
  { name: "وردي مخملي", hex: "#C98791" },
  { name: "خوخي دافئ", hex: "#D49B70" },
  { name: "زيتوني ناعم", hex: "#91A77C" },
  { name: "لافندر هادئ", hex: "#A795B5" },
  { name: "رملي ذهبي", hex: "#C4A46B" },
  { name: "فيروزي مطفأ", hex: "#7FA8A1" },
  { name: "تيراكوتا ناعم", hex: "#B88B7D" },
] as const;

function parseHex(hex: string): [number, number, number] {
  const clean = /^#[0-9A-Fa-f]{6}$/.test(hex)
    ? hex.slice(1)
    : DEFAULT_STAFF_PASTEL_COLOR.slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function mixHex(hexA: string, hexB: string, weightA: number): string {
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const r = clamp(r1 * weightA + r2 * (1 - weightA));
  const g = clamp(g1 * weightA + g2 * (1 - weightA));
  const b = clamp(b1 * weightA + b2 * (1 - weightA));
  return `#${r.toString(16).padStart(2, "0")}${g
    .toString(16)
    .padStart(2, "0")}${b.toString(16).padStart(2, "0")}`.toUpperCase();
}

function relativeLuminance(hex: string): number {
  const channels = parseHex(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/**
 * Computes restrained luxury appointment card surface & indicator colors from a staff swatch:
 * - Very light tinted ivory background (high contrast for dark espresso text)
 * - Subtle border blending staff color with the design system border token
 * - Distinct RTL right-side indicator stripe (`accentBar`)
 */
export function getPastelCardStyles(staffHex?: string | null) {
  const swatch =
    staffHex && /^#[0-9A-Fa-f]{6}$/.test(staffHex)
      ? staffHex
      : DEFAULT_STAFF_PASTEL_COLOR;
  const isAlreadyLight = relativeLuminance(swatch) > 0.65;

  return {
    swatch,
    cardBg: mixHex(swatch, "#FFFDFA", isAlreadyLight ? 0.22 : 0.14),
    cardBorder: mixHex(swatch, "#E7DED2", 0.32),
    accentBar: isAlreadyLight ? mixHex(swatch, "#75502F", 0.75) : swatch,
    accentInk: mixHex(swatch, "#34291F", 0.28),
  };
}
