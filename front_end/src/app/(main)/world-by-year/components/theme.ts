import cn from "@/utils/core/cn";

// wby-root marks every root that carries the page theme, including portals.
export const WORLD_BY_YEAR_THEME_CLASSNAME = cn(
  "wby-root [--wby-pad:clamp(16px,4vw,40px)]",
  "[--wby-bg:#fbfaf7] [--wby-card:#ffffff] [--wby-ink:44,73,105] [--wby-fg:#2c4969] [--wby-fg2:#34506e] [--wby-fg3:#2c4969] [--wby-fg4:#34506e]",
  "[--wby-t1:#3e5873] [--wby-t2:#4d657e] [--wby-t3:#566a81] [--wby-muted:#5c6f86] [--wby-dim:#62748a] [--wby-year:#161b21]",
  "[--wby-cap:#b02c78] [--wby-use:#097051]",
  "[--wby-kf-earlier:#ab5959] [--wby-kf-later:#607560]",
  "[--wby-line:rgba(44,73,105,.16)] [--wby-line2:rgba(44,73,105,.32)]",
  // A line or mark that tells the reader something stands at least 3:1
  // against --wby-bg: the hero's connectors and Today rule, and the opacity
  // of a forecast's mark that is not the one being read.
  "[--wby-rule:rgba(44,73,105,.6)] [--wby-mark-rest:.75]",
  "[--wby-glass:rgba(255,255,255,.55)] [--wby-glass-shadow:rgba(44,73,105,.08)] [--wby-pop-shadow:rgba(44,73,105,.18)]",
  "[--wby-veil-1:rgba(255,255,255,.74)] [--wby-veil-2:rgba(255,255,255,.8)] [--wby-veil-3:rgba(255,255,255,.86)]",
  "[--wby-ring-1:rgba(255,255,255,.95)] [--wby-ring-2:rgba(44,73,105,.1)] [--wby-ring-3:rgba(44,73,105,.14)] [--wby-divider:rgba(44,73,105,.1)] [--wby-panel:rgba(255,255,255,.7)]",
  "[--wby-ground:color-mix(in_srgb,var(--wby-bg)_96%,rgb(var(--wby-ink)))] [--wby-ground-card:var(--wby-card)]",
  "dark:[--wby-bg:#1c2127] dark:[--wby-card:#252b33] dark:[--wby-ink:255,255,255] dark:[--wby-fg:#f3f4f6] dark:[--wby-fg2:#eef0f3] dark:[--wby-fg3:#e8ebef] dark:[--wby-fg4:#e3e7ec]",
  "dark:[--wby-t1:#c3cad3] dark:[--wby-t2:#b3bbc6] dark:[--wby-t3:#9ba4b0] dark:[--wby-muted:#8791a0] dark:[--wby-dim:#8a94a2] dark:[--wby-year:#ffffff]",
  "dark:[--wby-cap:#f08cc4] dark:[--wby-use:#52cfa0]",
  "dark:[--wby-kf-earlier:#f3b4b4] dark:[--wby-kf-later:#c2dfc4]",
  "dark:[--wby-line:rgba(255,255,255,.13)] dark:[--wby-line2:rgba(255,255,255,.26)]",
  "dark:[--wby-rule:rgba(255,255,255,.36)] dark:[--wby-mark-rest:.75]",
  "dark:[--wby-glass:rgba(37,43,51,.58)] dark:[--wby-glass-shadow:rgba(0,0,0,.18)] dark:[--wby-pop-shadow:rgba(0,0,0,.28)]",
  "dark:[--wby-veil-1:rgba(28,33,39,.76)] dark:[--wby-veil-2:rgba(28,33,39,.78)] dark:[--wby-veil-3:rgba(28,33,39,.8)]",
  "dark:[--wby-ring-1:rgba(255,255,255,.26)] dark:[--wby-ring-2:rgba(255,255,255,.1)] dark:[--wby-ring-3:rgba(255,255,255,.08)] dark:[--wby-divider:rgba(255,255,255,.09)] dark:[--wby-panel:rgba(37,43,51,.7)]",
  "dark:[--wby-ground:color-mix(in_srgb,var(--wby-bg)_95%,rgb(var(--wby-ink)))] dark:[--wby-ground-card:color-mix(in_srgb,var(--wby-card)_95%,rgb(var(--wby-ink)))]"
);

export const KIND_COLOR = {
  cap: "var(--wby-cap)",
  use: "var(--wby-use)",
} as const;

export const KEY_FACTOR_COLOR = {
  earlier: "var(--wby-kf-earlier)",
  later: "var(--wby-kf-later)",
} as const;

// The area card's surface: the shadow and ring of the box, and the veil that
// lies over its copy of the band. The veil takes the area's palette from
// --wby-p0 and --wby-p1.
export const AREA_GLASS_CLASSNAME =
  "relative overflow-hidden shadow-[0_18px_44px_rgba(44,73,105,.1)] after:pointer-events-none after:absolute after:inset-0 after:z-[3] after:rounded-[inherit] after:p-px after:content-[''] after:[background:linear-gradient(180deg,var(--wby-ring-1),var(--wby-ring-2)_45%,var(--wby-ring-3))] after:[mask:linear-gradient(#000_0_0)_content-box_exclude,linear-gradient(#000_0_0)] dark:shadow-[0_18px_50px_rgba(0,0,0,.18)]";

export const AREA_GLASS_VEIL_CLASSNAME =
  "pointer-events-none absolute inset-0 z-[1] bg-[linear-gradient(150deg,rgba(var(--wby-p0),.12),rgba(var(--wby-p1),.05)_45%,transparent_75%),linear-gradient(180deg,var(--wby-veil-1),var(--wby-veil-2)_60%,var(--wby-veil-3))]";

export const FOCUS_RING_CLASSNAME =
  "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wby-year)]";

export const TODAY_PILL_CLASSNAME =
  "whitespace-nowrap rounded-full border border-[rgba(var(--wby-ink),.28)] bg-[var(--wby-card)] px-[7px] py-px text-[10.5px] font-medium leading-[1.3] text-[rgba(var(--wby-ink),.85)]";

export const GLASS_CARD_CLASSNAME = cn(
  "rounded-md border border-[rgba(var(--wby-ink),.07)] bg-[var(--wby-glass)] px-[13px] py-[11px] shadow-[0_10px_30px_var(--wby-glass-shadow)]",
  "before:absolute before:inset-0 before:z-0 before:rounded-[inherit] before:bg-inherit before:backdrop-blur-[18px] before:backdrop-saturate-[1.3] before:content-['']"
);
