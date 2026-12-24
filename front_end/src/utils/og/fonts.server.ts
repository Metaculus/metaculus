import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { CSSProperties } from "react";

export type OgFontWeight = 400 | 500 | 600 | 700 | 800;

export type OgFont = {
  name: string;
  data: Buffer;
  weight: OgFontWeight;
  style: "normal";
};

// Static instances of public/fonts/inter_variable.ttf. Browsers set the
// optical size axis from the font size, which moves glyph widths by a few
// percent, so each instance is pinned to the opsz the cards render at.
// Satori can't turn on OpenType features, so `-tnum` files have tabular
// figures frozen in (pyftfeatfreeze -f tnum). Regenerate with fontTools:
//   fonttools varLib.instancer inter_variable.ttf wght=700 opsz=20 -o x.ttf
//   fonttools ttLib --flavor woff -o inter-700-opsz20.woff x.ttf
const INTER_INSTANCES: {
  weight: OgFontWeight;
  opsz: number;
  tnum?: boolean;
}[] = [
  { weight: 400, opsz: 14 },
  { weight: 400, opsz: 14, tnum: true },
  { weight: 500, opsz: 14 },
  { weight: 500, opsz: 14, tnum: true },
  { weight: 700, opsz: 14 },
  { weight: 700, opsz: 14, tnum: true },
  { weight: 700, opsz: 18 },
  { weight: 700, opsz: 20 },
  { weight: 400, opsz: 28 },
  { weight: 400, opsz: 32 },
  // Same outlines and advances as public/fonts/inter_18pt-medium.ttf.
  { weight: 500, opsz: 18 },
  { weight: 500, opsz: 24 },
  { weight: 500, opsz: 28 },
  { weight: 600, opsz: 28 },
  { weight: 700, opsz: 26 },
  { weight: 700, opsz: 32 },
  { weight: 800, opsz: 32 },
];

// Chart labels ask for "Inter", which browsers resolve to
// public/fonts/inter_18pt-medium.ttf; this is that file with tabular figures.
const OG_CHART_FONT_FAMILY = "InterChart";

// The site's JetBrains Mono (next/font/google latin subset) pinned to wght 800.
const OG_MONO_FONT_FAMILY = "JetBrainsMono";

const OG_FONT_DIR = join(process.cwd(), "src/app/assets/fonts/og");

const interFamily = (opsz: number, tnum?: boolean) =>
  `Inter-opsz${opsz}${tnum ? "-tnum" : ""}`;

let fontsPromise: Promise<OgFont[]> | null = null;

export function getOgFonts(): Promise<OgFont[]> {
  fontsPromise ??= Promise.all([
    ...INTER_INSTANCES.map(async ({ weight, opsz, tnum }) => ({
      name: interFamily(opsz, tnum),
      data: await readFile(
        join(
          OG_FONT_DIR,
          `inter-${weight}-opsz${opsz}${tnum ? "-tnum" : ""}.woff`
        )
      ),
      weight,
      style: "normal" as const,
    })),
    readFile(join(OG_FONT_DIR, "inter-chart-tnum.woff")).then((data) => ({
      name: OG_CHART_FONT_FAMILY,
      data,
      weight: 500 as const,
      style: "normal" as const,
    })),
    readFile(join(OG_FONT_DIR, "jetbrains-mono-800.woff")).then((data) => ({
      name: OG_MONO_FONT_FAMILY,
      data,
      weight: 800 as const,
      style: "normal" as const,
    })),
  ]).catch((error) => {
    fontsPromise = null;
    throw error;
  });
  return fontsPromise;
}

/**
 * Inter at the given CSS size and weight, using the instance whose optical
 * size is closest to what a browser would apply.
 */
export function interFont(
  fontSize: number,
  fontWeight: OgFontWeight = 400,
  { tabularNums = false }: { tabularNums?: boolean } = {}
): CSSProperties {
  const targetOpsz = Math.min(32, Math.max(14, fontSize));
  const candidates = INTER_INSTANCES.filter(
    (f) => f.weight === fontWeight && !!f.tnum === tabularNums
  );
  const pool = candidates.length
    ? candidates
    : INTER_INSTANCES.filter((f) => f.weight === fontWeight && !f.tnum);
  const best = pool.reduce((a, b) =>
    Math.abs(b.opsz - targetOpsz) < Math.abs(a.opsz - targetOpsz) ? b : a
  );
  return {
    fontFamily: interFamily(best.opsz, best.tnum),
    fontSize,
    fontWeight,
  };
}

// Inter's ascent and descent (hhea, 2048 units per em); same in every face.
const ASCENT = 1984 / 2048;
const DESCENT = 494 / 2048;

/**
 * Baseline offset from the top of a `lineHeight` line box. Browsers and
 * satori both round ascent and descent to whole pixels and floor the
 * half-leading.
 */
export function textBaseline(fontSize: number, lineHeight: number) {
  const ascent = Math.round(ASCENT * fontSize);
  const descent = Math.round(DESCENT * fontSize);
  return Math.floor((lineHeight - ascent - descent) / 2) + ascent;
}

/** Inter text in a `lineHeight` line box. */
export function interText(
  fontSize: number,
  fontWeight: OgFontWeight,
  lineHeight: number,
  options?: { tabularNums?: boolean }
): CSSProperties {
  return {
    ...interFont(fontSize, fontWeight, options),
    lineHeight: `${lineHeight}px`,
  };
}

/** The face chart SVG text renders with (tabular figures). */
export function chartFont(fontSize: number): CSSProperties {
  return { fontFamily: OG_CHART_FONT_FAMILY, fontSize, fontWeight: 500 };
}

/** JetBrains Mono ExtraBold, the only weight bundled. */
export function monoFont(fontSize: number): CSSProperties {
  return { fontFamily: OG_MONO_FONT_FAMILY, fontSize, fontWeight: 800 };
}

// Browsers draw weight-650 chart text by emboldening the 500 face; a stroke
// in the text color gets close to that.
export function fauxBold(fontSize: number, color: string): CSSProperties {
  return { WebkitTextStroke: `${(fontSize / 24).toFixed(2)}px ${color}` };
}
