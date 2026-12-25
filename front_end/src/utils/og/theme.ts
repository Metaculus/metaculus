import { METAC_COLORS } from "@/constants/colors";

export type OgTheme = "light" | "dark";

type ThemedColor = { DEFAULT?: string; dark?: string };

export function parseOgTheme(
  value: string | null | undefined,
  fallback: OgTheme
): OgTheme {
  if (value === "light" || value === "dark") return value;
  return fallback;
}

export function themeColor(color: ThemedColor, theme: OgTheme): string {
  const value =
    theme === "dark"
      ? (color.dark ?? color.DEFAULT)
      : (color.DEFAULT ?? color.dark);
  return value ?? "transparent";
}

/** Shorthand: `ogColor(theme)("gray", 700)`. */
export function ogColors(theme: OgTheme) {
  return <K extends keyof typeof METAC_COLORS>(
    palette: K,
    shade: keyof (typeof METAC_COLORS)[K]
  ) => themeColor(METAC_COLORS[palette][shade] as ThemedColor, theme);
}

/** `#rrggbb` + alpha (0–1) → `rgba(...)`. */
export function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h.slice(0, 6);
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
