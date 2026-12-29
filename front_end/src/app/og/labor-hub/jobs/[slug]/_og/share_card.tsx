import type { CSSProperties } from "react";

import type { WallYear } from "@/app/(main)/labor-hub/jobs/helpers/wall_types";
import { interFont, monoFont } from "@/utils/og/fonts.server";
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
} from "@/utils/og/image_response.server";
import { SvgText } from "@/utils/og/svg_text";

// ShareCardPreview (labor-hub/jobs/components/share_card_preview.tsx) with
// its SVG text drawn by satori.
const BG = "#283441";
const TEXT_LIGHT = "#d7e7f7";
const TEXT_MUTED = "#a9c0d6";
const GREEN = "#19d8a2";
const RED = "#ff4642";
const GRAY = "#c8ccce";

const CX0 = 60;
const CX1 = 1140;
const CY_TOP = 110;
const CY_BOTTOM = 540;

type Props = {
  jobName: string;
  forecasts: Record<WallYear, number | null>;
  forecasterCount: number | null;
  year: WallYear;
};

function formatPercent(value: number | null): string {
  if (value == null) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(0)}%`;
}

function valueColor(value: number | null): string {
  if (value == null) return GRAY;
  if (value > 0) return GREEN;
  if (value < 0) return RED;
  return TEXT_LIGHT;
}

const pointColor = (v: number) => (v > 0 ? GREEN : v < 0 ? RED : GRAY);

// The card's SVG asks for "Inter", which browsers resolve to the site's
// inter_18pt-medium.ttf declared as weight 400 (opsz 18, wght 500 here).
// Heavier weights are synthesized: Skia strokes the outline with a width of
// size/24 at 9px, easing to size/32 at 36px and above.
function cardFont(fontSize: number, weight: 400 | 600 | 700, color: string) {
  const style: CSSProperties = {
    ...interFont(18, 500),
    fontSize,
    color,
  };
  if (weight === 400) return style;
  const t = Math.min(1, Math.max(0, (fontSize - 9) / 27));
  const ratio = 1 / 24 + t * (1 / 32 - 1 / 24);
  return {
    ...style,
    WebkitTextStroke: `${(fontSize * ratio).toFixed(3)}px ${color}`,
  };
}

// JetBrains Mono ascent and descent (hhea, 1000 units per em).
const MONO_ASCENT = 1.02;
const MONO_DESCENT = 0.3;

/** Top of a `fontSize`-tall line box whose JetBrains Mono baseline is `y`. */
function monoTop(y: number, fontSize: number) {
  const ascent = Math.round(MONO_ASCENT * fontSize);
  const descent = Math.round(MONO_DESCENT * fontSize);
  return y - (Math.floor((fontSize - ascent - descent) / 2) + ascent);
}

export function JobShareCard({
  jobName,
  forecasts,
  forecasterCount,
  year,
}: Props) {
  const value = forecasts[year];
  const yearNum = Number(year);

  // Faint forecast line, truncated at the focused year.
  const points = [
    { year: 2025, value: 0 },
    { year: 2027, value: forecasts["2027"] },
    { year: 2030, value: forecasts["2030"] },
    { year: 2035, value: forecasts["2035"] },
  ].filter(
    (p): p is { year: number; value: number } =>
      p.value != null && p.year <= yearNum
  );

  const vMin = Math.min(0, ...points.map((p) => p.value));
  const vMax = Math.max(0, ...points.map((p) => p.value));
  const vRange = Math.max(vMax - vMin, 5);
  const xFor = (yr: number) => CX0 + ((yr - 2025) / 10) * (CX1 - CX0);
  const yFor = (v: number) =>
    CY_BOTTOM - ((v - vMin) / vRange) * (CY_BOTTOM - CY_TOP);
  const polyline = points
    .map((p) => `${xFor(p.year)},${yFor(p.value)}`)
    .join(" ");

  const lineGradientId = "lh-share-forecast-line";
  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  const firstX = firstPoint ? xFor(firstPoint.year) : 0;
  const lastX = lastPoint ? xFor(lastPoint.year) : 1;
  const lineSpan = lastX - firstX || 1;
  const heroSize = 200;

  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
        backgroundColor: BG,
      }}
    >
      <svg
        width={OG_IMAGE_WIDTH}
        height={OG_IMAGE_HEIGHT}
        viewBox={`0 0 ${OG_IMAGE_WIDTH} ${OG_IMAGE_HEIGHT}`}
        style={{ position: "absolute", top: 0, left: 0 }}
      >
        {points.length > 1 && (
          <defs>
            <linearGradient
              id={lineGradientId}
              gradientUnits="userSpaceOnUse"
              x1={firstX}
              y1="0"
              x2={lastX}
              y2="0"
            >
              {points.map((p) => (
                <stop
                  key={p.year}
                  offset={`${(((xFor(p.year) - firstX) / lineSpan) * 100).toFixed(2)}%`}
                  stopColor={pointColor(p.value)}
                />
              ))}
            </linearGradient>
          </defs>
        )}
        <g opacity="0.22">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const gy = CY_TOP + f * (CY_BOTTOM - CY_TOP);
            return (
              <line
                key={f}
                x1={CX0}
                x2={CX1}
                y1={gy}
                y2={gy}
                stroke={TEXT_MUTED}
                strokeWidth="2"
                strokeDasharray="2 10"
                strokeLinecap="round"
              />
            );
          })}
        </g>
        {points.length > 1 && (
          <g opacity="0.28">
            <polyline
              points={polyline}
              fill="none"
              stroke={`url(#${lineGradientId})`}
              strokeWidth="9"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {points.map((p) => (
              <circle
                key={p.year}
                cx={xFor(p.year)}
                cy={yFor(p.value)}
                r="11"
                fill={pointColor(p.value)}
              />
            ))}
          </g>
        )}
      </svg>

      <SvgText
        x={60}
        y={92}
        fontSize={26}
        style={{
          ...cardFont(26, 600, TEXT_MUTED),
          letterSpacing: 2,
          width: 1080,
        }}
      >
        METACULUS · LABOR AUTOMATION HUB
      </SvgText>

      <div
        style={{
          position: "absolute",
          left: 60,
          top: monoTop(380, heroSize),
          display: "flex",
          ...monoFont(heroSize),
          lineHeight: `${heroSize}px`,
          whiteSpace: "nowrap",
          color: valueColor(value),
        }}
      >
        {formatPercent(value)}
      </div>

      <SvgText
        x={62}
        y={470}
        fontSize={52}
        style={{ ...cardFont(52, 600, TEXT_LIGHT), width: 1078 }}
      >
        {`${jobName}, by ${year}`}
      </SvgText>

      <SvgText
        x={60}
        y={580}
        fontSize={26}
        style={cardFont(26, 400, TEXT_MUTED)}
      >
        {forecasterCount != null
          ? `Median of ${forecasterCount} forecasters`
          : "Live community forecast"}
      </SvgText>
      <SvgText
        x={1140}
        y={580}
        fontSize={26}
        anchor="end"
        style={cardFont(26, 700, TEXT_LIGHT)}
      >
        metaculus.com/labor-hub
      </SvgText>
    </div>
  );
}
