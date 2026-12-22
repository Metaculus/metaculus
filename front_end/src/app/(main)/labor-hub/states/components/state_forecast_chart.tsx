"use client";

import { useTranslations } from "next-intl";
import {
  type PointerEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import { METAC_COLORS } from "@/constants/colors";
import { usePrintOverride } from "@/contexts/theme_override_context";
import useAppTheme from "@/hooks/use_app_theme";
import useContainerSize from "@/hooks/use_container_size";
import cn from "@/utils/core/cn";

import { formatSignedPercent } from "../../jobs/helpers/format";
import { type Comparison } from "../helpers/comparison";
import {
  BASE_YEAR,
  type ChangeValue,
  niceTicks,
  tickDomain,
  roundLevel,
} from "../helpers/levels";

export type ChartHistoryPoint = { year: number; value: number; level: number };

type Props = {
  history: ChartHistoryPoint[];
  targetYear: number;
  forecast: ChangeValue | null;
  forecastLevel: number | null;
  projection: { value: number; label: string } | null;
  regionLabel: string;
  /** Other places forecasting the same thing; Compare zooms in on them. */
  comparisons: Comparison[];
  sourceLine: string;
  locale: string;
  /** Plain unit for the hover text ("jobs"), or null to show levels alone. */
  levelUnitLabel: string | null;
  labels: { historical: string; forecast: string; mostLikely: string };
  ariaLabel: string;
};

const PAD_TOP = 30;
const PAD_BOTTOM = 26;
const PAD_LEFT = 42;
const LABEL_GAP = 12;
const LABEL_MIN_SPACING = 13;
const ZOOM_MS = 450;
const OWN_KEY = "__own__";
// Print stacks the card into one column at a width the page can't measure
// before printing, so the chart draws at this size and scales to the page.
const PRINT_SIZE = { width: 600, height: 280 };

type EndLabel = {
  key: string;
  text: string;
  y: number;
  fill: string;
  weight: number;
};

/** Spreads labels vertically so none overlap, keeping them inside [top, bottom]. */
function spreadLabels(labels: EndLabel[], top: number, bottom: number) {
  const sorted = [...labels].sort((a, b) => a.y - b.y);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1] as EndLabel;
    const current = sorted[i] as EndLabel;
    current.y = Math.max(current.y, prev.y + LABEL_MIN_SPACING);
  }
  const overflow = (sorted.at(-1)?.y ?? 0) - bottom;
  if (overflow > 0) sorted.forEach((label) => (label.y -= overflow));
  const underflow = top - (sorted[0]?.y ?? top);
  if (underflow > 0) sorted.forEach((label) => (label.y += underflow));
  return sorted;
}

let measureContext: CanvasRenderingContext2D | null = null;

/** A label's width in the page's font; an estimate where there's no canvas. */
function textWidth(text: string, fontSize: number, weight = 400) {
  if (typeof document !== "undefined") {
    measureContext ??= document.createElement("canvas").getContext("2d");
  }
  if (!measureContext) return text.length * fontSize * 0.58;
  measureContext.font = `${weight} ${fontSize}px ${getComputedStyle(document.body).fontFamily}`;
  return measureContext.measureText(text).width;
}

const lerp = (from: number, to: number, t: number) => from + (to - from) * t;
const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** Years from 2025 to the target, as many as fit without touching. */
function yearTicks(
  from: number,
  targetYear: number,
  pxPerYear: number,
  minGap: number
) {
  const step = [1, 2, 3, 5, 10].find((s) => s * pxPerYear >= minGap) ?? 10;
  const ticks: number[] = [];
  for (let year = BASE_YEAR; year >= from; year -= step) ticks.unshift(year);
  if (targetYear > BASE_YEAR) {
    for (let year = BASE_YEAR + step; year < targetYear; year += step) {
      ticks.push(year);
    }
    const last = ticks.at(-1) ?? BASE_YEAR;
    if ((targetYear - last) * pxPerYear < minGap) ticks.pop();
    ticks.push(targetYear);
  }
  return ticks;
}

export function StateForecastChart({
  history,
  targetYear,
  forecast,
  forecastLevel,
  projection,
  regionLabel,
  comparisons,
  sourceLine,
  locale,
  levelUnitLabel,
  labels,
  ariaLabel,
}: Props) {
  const t = useTranslations();
  const measured = useContainerSize<HTMLDivElement>();
  const isPrintMode = usePrintOverride();
  const { ref } = measured;
  const { width, height } = isPrintMode ? PRINT_SIZE : measured;
  const { getThemeColor } = useAppTheme();
  const gradientId = `state-forecast-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [hoverYear, setHoverYear] = useState<number | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [zoom, setZoom] = useState(0);
  const zoomRef = useRef(0);
  const canCompare = comparisons.length > 0 && forecast != null;

  useEffect(() => {
    const to = compare ? 1 : 0;
    const from = zoomRef.current;
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)")
      .matches
      ? 0
      : ZOOM_MS;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = duration ? Math.min(1, (now - start) / duration) : 1;
      zoomRef.current = lerp(from, to, easeInOut(progress));
      setZoom(zoomRef.current);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [compare]);

  const colors = {
    grid: getThemeColor(METAC_COLORS.gray["400"]),
    tick: getThemeColor(METAC_COLORS.gray["500"]),
    history: getThemeColor(METAC_COLORS.gray["500"]),
    note: getThemeColor(METAC_COLORS.gray["700"]),
    divider: getThemeColor(METAC_COLORS.blue["600"]),
    quartile: getThemeColor(METAC_COLORS.blue["700"]),
    // The US is a reference, like the projection: dashed and gray, a shade
    // darker than the projection so the two read apart.
    us: getThemeColor(METAC_COLORS.gray["700"]),
    other: getThemeColor(METAC_COLORS.blue["500"]),
    otherHover: getThemeColor(METAC_COLORS.blue["600"]),
    otherText: getThemeColor(METAC_COLORS.blue["700"]),
    card: getThemeColor(METAC_COLORS.gray["0"]),
    sign: getThemeColor(
      forecast == null || forecast.median === 0
        ? METAC_COLORS.blue["700"]
        : forecast.median < 0
          ? METAC_COLORS["mc-option"]["2"]
          : METAC_COLORS["mc-option"]["3"]
    ),
  };

  const numberFormat = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale]
  );

  const frame = useMemo(() => {
    if (!width || !height) return null;
    const compact = width < 420;
    const labelSize = compact ? 11 : 12;
    const name = (c: Comparison) => (compact ? c.short : c.label);

    // End labels as drawn: the state's own bold at labelSize, the rest a size
    // smaller. Compare's labels turn bold on hover, so they're measured bold.
    const own = (text: string) => textWidth(text, labelSize, 700);
    const plain = (text: string) => textWidth(text, labelSize - 1, 400);
    const hoverable = (text: string) => textWidth(text, labelSize - 1, 700);
    const zoomWidths =
      canCompare && forecast
        ? [
            own(`${regionLabel} ${formatSignedPercent(forecast.median)}`),
            ...comparisons.map((c) =>
              hoverable(`${name(c)} ${formatSignedPercent(c.change.median)}`)
            ),
            ...(projection
              ? [
                  plain(
                    `${projection.label} ${formatSignedPercent(projection.value)}`
                  ),
                ]
              : []),
          ]
        : [];
    const fullWidths = [
      forecast ? own(regionLabel) : 0,
      forecast?.upper != null ? plain(formatSignedPercent(forecast.upper)) : 0,
      forecast?.lower != null ? plain(formatSignedPercent(forecast.lower)) : 0,
      projection ? plain(projection.label) : 0,
    ];
    // Each view leaves only the room its own end labels need, so the plot
    // runs to the card's edge until Compare brings in the longer labels.
    const gutterFor = (widths: number[]) =>
      Math.min(
        LABEL_GAP + Math.max(0, ...widths) + 4,
        width * (compact ? 0.5 : 0.38)
      );
    const fullGutter = gutterFor(fullWidths);
    const zoomGutter = zoomWidths.length ? gutterFor(zoomWidths) : fullGutter;

    const left = PAD_LEFT;
    const fullRight = width - fullGutter;
    const zoomRight = width - zoomGutter;
    const top = PAD_TOP;
    const bottom = height - PAD_BOTTOM;
    const x0 = history[0]?.year ?? BASE_YEAR;
    const minGap = textWidth("2020", labelSize) + 8;

    const forecastValues = [
      0,
      ...(forecast
        ? [forecast.median, forecast.lower, forecast.upper].filter(
            (v): v is number => v != null
          )
        : []),
      ...(projection ? [projection.value] : []),
    ];
    const plotted = [...forecastValues, ...history.map((p) => p.value)];
    const fullTicks = niceTicks(
      Math.min(...plotted),
      Math.max(...plotted),
      compact ? 3 : 4
    );
    // Zoomed in, the axis fits the medians and the state's own range; other
    // places' ranges may run past the edge, with their ends written anyway.
    const zoomValues = [
      ...forecastValues,
      ...comparisons.map((c) => c.change.median),
    ];
    const zoomTicks = niceTicks(
      Math.min(...zoomValues),
      Math.max(...zoomValues),
      compact ? 3 : 4
    );

    const fullDomain = tickDomain(
      fullTicks,
      Math.min(...plotted),
      Math.max(...plotted)
    );
    const zoomDomain = tickDomain(
      zoomTicks,
      Math.min(...zoomValues),
      Math.max(...zoomValues)
    );

    return {
      compact,
      labelSize,
      name,
      left,
      fullRight,
      zoomRight,
      top,
      bottom,
      x0,
      fullTicks,
      zoomTicks,
      fullDomain,
      zoomDomain,
      fullYears: yearTicks(
        x0,
        targetYear,
        (fullRight - left) / Math.max(1, targetYear - x0),
        minGap
      ),
      zoomYears: yearTicks(
        BASE_YEAR,
        targetYear,
        (zoomRight - left) / Math.max(1, targetYear - BASE_YEAR),
        minGap
      ),
    };
  }, [
    width,
    height,
    history,
    targetYear,
    forecast,
    projection,
    regionLabel,
    comparisons,
    canCompare,
  ]);

  if (!frame) {
    return (
      <ChartPanel
        chartRef={ref}
        sourceLine={sourceLine}
        toggle={null}
        chart={null}
      />
    );
  }

  const { left, top, bottom, labelSize, compact } = frame;
  const right = lerp(frame.fullRight, frame.zoomRight, zoom);
  const xStart = lerp(frame.x0, BASE_YEAR, zoom);
  const x = (year: number) =>
    left +
    ((year - xStart) / Math.max(1, targetYear - xStart)) * (right - left);
  const yMin = lerp(frame.fullDomain[0], frame.zoomDomain[0], zoom);
  const yMax = lerp(frame.fullDomain[1], frame.zoomDomain[1], zoom);
  const y = (value: number) =>
    bottom - ((value - yMin) / (yMax - yMin || 1)) * (bottom - top);
  const clampY = (value: number) => Math.min(bottom, Math.max(top, y(value)));
  const full = 1 - zoom;
  const zoomedIn = compare && zoom > 0.99;

  const series =
    canCompare && forecast
      ? [
          {
            key: OWN_KEY,
            change: forecast,
            line: colors.sign,
            text: colors.sign,
          },
          ...comparisons.map((c) => ({
            key: c.region,
            change: c.change,
            line: c.isUs
              ? colors.us
              : hoverKey === c.region
                ? colors.otherHover
                : colors.other,
            text: c.isUs ? colors.us : colors.otherText,
          })),
        ]
      : [];
  const hovered = zoomedIn
    ? (series.find((s) => s.key === hoverKey) ?? null)
    : null;
  const dim = (key: string) => (hovered && hovered.key !== key ? 0.35 : 1);

  const fullLabels = spreadLabels(
    [
      ...(forecast
        ? [
            {
              key: "region",
              text: regionLabel,
              y: y(forecast.median),
              fill: colors.sign,
              weight: 700,
            },
          ]
        : []),
      ...(forecast?.upper != null
        ? [
            {
              key: "upper",
              text: formatSignedPercent(forecast.upper),
              y: y(forecast.upper),
              fill: colors.quartile,
              weight: 400,
            },
          ]
        : []),
      ...(forecast?.lower != null
        ? [
            {
              key: "lower",
              text: formatSignedPercent(forecast.lower),
              y: y(forecast.lower),
              fill: colors.quartile,
              weight: 400,
            },
          ]
        : []),
      ...(projection
        ? [
            {
              key: "projection",
              text: projection.label,
              y: y(projection.value),
              fill: colors.history,
              weight: 400,
            },
          ]
        : []),
    ],
    top,
    bottom
  );

  const zoomLabels =
    canCompare && forecast
      ? spreadLabels(
          [
            {
              key: OWN_KEY,
              text: `${regionLabel} ${formatSignedPercent(forecast.median)}`,
              y: y(forecast.median),
              fill: colors.sign,
              weight: 700,
            },
            ...comparisons.map((c) => ({
              key: c.region,
              text: `${frame.name(c)} ${formatSignedPercent(c.change.median)}`,
              y: y(c.change.median),
              fill: c.isUs ? colors.us : colors.otherText,
              weight: c.isUs || hoverKey === c.region ? 600 : 500,
            })),
            ...(projection
              ? [
                  {
                    key: "projection",
                    text: `${projection.label} ${formatSignedPercent(projection.value)}`,
                    y: y(projection.value),
                    fill: colors.history,
                    weight: 400,
                  },
                ]
              : []),
          ],
          top,
          bottom
        )
      : [];

  const hoverYears = [
    ...history.map((point) => point.year),
    ...(forecast ? [targetYear] : []),
  ];

  const pickAt = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;

    if (zoomedIn) {
      setHoverYear(null);
      const candidates =
        px > right
          ? zoomLabels
              .filter((label) => series.some((s) => s.key === label.key))
              .map((label) => ({ key: label.key, distance: label.y - py }))
          : series.map((s) => {
              const along = Math.min(
                1,
                Math.max(
                  0,
                  (px - x(BASE_YEAR)) / (x(targetYear) - x(BASE_YEAR))
                )
              );
              const lineY = lerp(y(0), y(s.change.median), along);
              return { key: s.key, distance: lineY - py };
            });
      const nearest = candidates.reduce<{
        key: string;
        distance: number;
      } | null>(
        (best, c) =>
          best == null || Math.abs(c.distance) < Math.abs(best.distance)
            ? c
            : best,
        null
      );
      setHoverKey(nearest?.key ?? null);
      return;
    }

    if (compare || zoom > 0.01 || hoverYears.length === 0) return;
    const nearest = hoverYears.reduce((best, year) =>
      Math.abs(x(year) - px) < Math.abs(x(best) - px) ? year : best
    );
    setHoverYear(nearest);
  };

  const clearHover = (event: PointerEvent<SVGSVGElement>) => {
    // A tap on a phone keeps its pick until the next tap.
    if (event.pointerType !== "mouse") return;
    setHoverYear(null);
    setHoverKey(null);
  };

  const hoverText = (() => {
    if (hoverYear == null || zoom > 0.01) return null;
    const unit = levelUnitLabel ? ` ${levelUnitLabel}` : "";
    if (hoverYear === targetYear && forecast) {
      const level =
        forecastLevel != null
          ? ` (${numberFormat.format(roundLevel(forecastLevel))})`
          : "";
      return `${labels.mostLikely} ${formatSignedPercent(forecast.median)}${level}`;
    }
    const point = history.find((p) => p.year === hoverYear);
    return point
      ? `${hoverYear}: ${numberFormat.format(point.level)}${unit}`
      : null;
  })();

  const fmtTick = (value: number) =>
    formatSignedPercent(value, Number.isInteger(value) ? 0 : 1);
  const tickSets = [
    { ticks: frame.fullTicks, opacity: full, key: "full" },
    { ticks: frame.zoomTicks, opacity: zoom, key: "zoom" },
  ];
  const yearSets = [
    { years: frame.fullYears, opacity: full, key: "full" },
    { years: frame.zoomYears, opacity: zoom, key: "zoom" },
  ];
  const plotClip = `${gradientId}-plot`;

  const chart = (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={ariaLabel}
      className="block touch-pan-y select-none print:h-auto print:w-full"
      onPointerMove={pickAt}
      onPointerDown={pickAt}
      onPointerLeave={clearHover}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor={colors.history} />
          <stop offset="100%" stopColor={colors.sign} />
        </linearGradient>
        <clipPath id={plotClip}>
          <rect
            x={left - 4}
            y={top}
            width={width - left + 4}
            height={bottom - top}
          />
        </clipPath>
      </defs>

      {tickSets.map(({ ticks, opacity, key }) =>
        opacity < 0.01
          ? null
          : ticks.map((tick) => {
              const ty = y(tick);
              if (ty < top - 1 || ty > bottom + 1) return null;
              return (
                <g key={`${key}-${tick}`} opacity={opacity}>
                  <line
                    x1={left}
                    x2={right}
                    y1={ty}
                    y2={ty}
                    stroke={colors.grid}
                    strokeDasharray="1 5"
                    strokeLinecap="round"
                  />
                  <text
                    x={left - 6}
                    y={ty}
                    textAnchor="end"
                    dominantBaseline="middle"
                    fontSize={labelSize}
                    fill={colors.tick}
                  >
                    {fmtTick(tick)}
                  </text>
                </g>
              );
            })
      )}

      {yearSets.map(({ years, opacity, key }) =>
        opacity < 0.01
          ? null
          : years.map((year) => {
              const tx = x(year);
              if (tx < left - 8) return null;
              return (
                <text
                  key={`${key}-${year}`}
                  x={tx}
                  y={height - 8}
                  opacity={opacity}
                  textAnchor="middle"
                  fontSize={labelSize}
                  fontWeight={year === hoverYear ? 600 : 400}
                  fill={year === hoverYear ? colors.note : colors.tick}
                >
                  {year}
                </text>
              );
            })
      )}

      {history.length > 1 && full > 0.01 && (
        <g opacity={full}>
          <line
            x1={x(BASE_YEAR)}
            x2={x(BASE_YEAR)}
            y1={top}
            y2={bottom}
            stroke={colors.divider}
            strokeWidth={1.5}
            strokeDasharray="6 4"
            opacity={0.8}
          />
          {[
            { text: labels.historical, x: (left + x(BASE_YEAR)) / 2 },
            { text: labels.forecast, x: (x(BASE_YEAR) + right) / 2 },
          ].map(({ text, x: tx }) => (
            <text
              key={text}
              x={tx}
              y={16}
              textAnchor="middle"
              fontSize={10}
              fontWeight={600}
              letterSpacing="0.08em"
              fill={colors.divider}
            >
              {text}
            </text>
          ))}
        </g>
      )}

      {hoverYear != null && (
        <line
          x1={x(hoverYear)}
          x2={x(hoverYear)}
          y1={top}
          y2={bottom}
          stroke={colors.grid}
          strokeDasharray="4 3"
          opacity={0.75}
        />
      )}

      <g clipPath={`url(#${plotClip})`}>
        {full > 0.01 && (
          <g opacity={full}>
            <polyline
              points={history
                .map((p) => `${x(p.year)},${y(p.value)}`)
                .join(" ")}
              fill="none"
              stroke={colors.history}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {history.map((p) => (
              <circle
                key={p.year}
                cx={x(p.year)}
                cy={y(p.value)}
                r={compact ? 2 : 2.5}
                fill={colors.history}
              />
            ))}
          </g>
        )}

        {hovered &&
          hovered.change.lower != null &&
          hovered.change.upper != null && (
            <g pointerEvents="none">
              <polygon
                points={[
                  `${x(BASE_YEAR)},${y(0)}`,
                  `${x(targetYear)},${y(hovered.change.upper)}`,
                  `${x(targetYear)},${y(hovered.change.lower)}`,
                ].join(" ")}
                fill={hovered.line}
                opacity={0.16}
              />
              {[hovered.change.upper, hovered.change.lower].map((value) => (
                <line
                  key={value}
                  x1={x(targetYear) - 5}
                  x2={x(targetYear) + 5}
                  y1={y(value)}
                  y2={y(value)}
                  stroke={hovered.line}
                  strokeWidth={2}
                />
              ))}
            </g>
          )}

        {zoom > 0.01 &&
          comparisons.map((c) => (
            <g key={c.region} opacity={zoom * dim(c.region)}>
              <line
                x1={x(BASE_YEAR)}
                y1={y(0)}
                x2={x(targetYear)}
                y2={y(c.change.median)}
                stroke={
                  c.isUs
                    ? colors.us
                    : hoverKey === c.region
                      ? colors.otherHover
                      : colors.other
                }
                strokeWidth={hoverKey === c.region ? 2 : c.isUs ? 1.75 : 1.25}
                strokeDasharray={c.isUs ? "5 4" : undefined}
              />
              <circle
                cx={x(targetYear)}
                cy={y(c.change.median)}
                r={c.isUs ? 3 : 2.5}
                fill={c.isUs ? colors.us : colors.otherHover}
              />
            </g>
          ))}
      </g>

      {projection && (
        <g opacity={dim("projection")}>
          <line
            x1={x(BASE_YEAR)}
            y1={y(0)}
            x2={x(targetYear)}
            y2={y(projection.value)}
            stroke={colors.history}
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />
          <circle
            cx={x(targetYear)}
            cy={y(projection.value)}
            r={3}
            fill={colors.history}
          />
        </g>
      )}

      {forecast && (
        <g opacity={dim(OWN_KEY)}>
          <line
            x1={x(BASE_YEAR)}
            y1={y(0)}
            x2={x(targetYear)}
            y2={y(forecast.median)}
            stroke={`url(#${gradientId})`}
            strokeWidth={2}
          />
          {forecast.lower != null && forecast.upper != null && full > 0.01 && (
            <g stroke={colors.sign} strokeWidth={2} opacity={full}>
              <line
                x1={x(targetYear)}
                x2={x(targetYear)}
                y1={y(forecast.lower)}
                y2={y(forecast.upper)}
              />
              {[forecast.lower, forecast.upper].map((value) => (
                <line
                  key={value}
                  x1={x(targetYear) - 5}
                  x2={x(targetYear) + 5}
                  y1={y(value)}
                  y2={y(value)}
                />
              ))}
            </g>
          )}
          <circle
            cx={x(targetYear)}
            cy={y(forecast.median)}
            r={compact ? 5 : 6}
            fill={colors.card}
            stroke={colors.sign}
            strokeWidth={2}
          />
        </g>
      )}

      {[
        { set: fullLabels, opacity: full, zoomed: false },
        { set: zoomLabels, opacity: zoom, zoomed: true },
      ].map(({ set, opacity, zoomed }) =>
        opacity < 0.01
          ? null
          : set.map((label) => (
              <text
                key={`${zoomed ? "zoom" : "full"}-${label.key}`}
                x={x(targetYear) + LABEL_GAP}
                y={label.y}
                opacity={opacity * (zoomed ? dim(label.key) : 1)}
                dominantBaseline="middle"
                fontSize={label.weight >= 700 ? labelSize : labelSize - 1}
                fontWeight={hovered?.key === label.key ? 700 : label.weight}
                fill={label.fill}
              >
                {label.text}
              </text>
            ))
      )}

      {hovered &&
        hovered.change.lower != null &&
        hovered.change.upper != null &&
        [
          { value: hovered.change.upper, high: true },
          { value: hovered.change.lower, high: false },
        ].map(({ value, high }) => {
          const text = formatSignedPercent(value);
          return (
            <text
              key={high ? "high" : "low"}
              x={x(targetYear) - 9}
              y={clampY(value) + (high ? -2 : 2)}
              textAnchor="end"
              dominantBaseline={high ? "auto" : "hanging"}
              fontSize={labelSize - 1}
              fontWeight={600}
              fill={hovered.text}
              stroke={colors.card}
              strokeWidth={3}
              paintOrder="stroke"
              pointerEvents="none"
            >
              {compact
                ? text
                : t(high ? "laborHubStateAsHighAs" : "laborHubStateAsLowAs", {
                    value: text,
                  })}
            </text>
          );
        })}

      {hoverText && hoverYear != null && (
        <HoverBadge
          text={hoverText}
          x={x(hoverYear)}
          y={top + 2}
          maxX={width}
          color={colors.note}
          background={colors.card}
          border={colors.grid}
        />
      )}
    </svg>
  );

  return (
    <ChartPanel
      chartRef={ref}
      sourceLine={sourceLine}
      chart={chart}
      toggle={
        canCompare ? (
          <CompareSwitch
            on={compare}
            label={t("laborHubStateCompare")}
            onChange={(on) => {
              setCompare(on);
              setHoverKey(null);
              setHoverYear(null);
            }}
          />
        ) : null
      }
    />
  );
}

function ChartPanel({
  chartRef,
  toggle,
  chart,
  sourceLine,
}: {
  chartRef: Ref<HTMLDivElement>;
  toggle: ReactNode;
  chart: ReactNode;
  sourceLine: string;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <p className="m-0 min-w-0 text-xs text-gray-500 dark:text-gray-500-dark">
          {sourceLine}
        </p>
        {toggle}
      </div>
      <div
        ref={chartRef}
        className="h-[228px] @[52rem]:h-auto @[52rem]:min-h-[300px] @[52rem]:flex-1 print:h-auto print:min-h-0"
      >
        {chart}
      </div>
    </div>
  );
}

function CompareSwitch({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full bg-blue-200 py-1.5 pl-2 pr-3.5 text-[13px] font-medium leading-tight text-blue-800 transition-colors hover:bg-blue-300 dark:bg-blue-200-dark dark:text-blue-800-dark dark:hover:bg-blue-300-dark print:hidden"
    >
      <span
        aria-hidden="true"
        className={cn(
          "relative h-[18px] w-[30px] shrink-0 rounded-full transition-colors motion-reduce:transition-none",
          on
            ? "bg-blue-900 dark:bg-blue-900-dark"
            : "bg-blue-500 dark:bg-blue-500-dark"
        )}
      >
        <span
          className={cn(
            "absolute left-[3px] top-[3px] size-3 rounded-full bg-gray-0 transition-transform motion-reduce:transition-none dark:bg-gray-0-dark",
            on && "translate-x-3"
          )}
        />
      </span>
      {label}
    </button>
  );
}

function HoverBadge({
  text,
  x,
  y,
  maxX,
  color,
  background,
  border,
}: {
  text: string;
  x: number;
  y: number;
  maxX: number;
  color: string;
  background: string;
  border: string;
}) {
  const badgeWidth = textWidth(text, 12, 600) + 14;
  const onLeft = x + 8 + badgeWidth > maxX;
  const badgeX = onLeft ? x - 8 - badgeWidth : x + 8;
  return (
    <g pointerEvents="none">
      <rect
        x={badgeX}
        y={y}
        width={badgeWidth}
        height={22}
        rx={4}
        fill={background}
        stroke={border}
      />
      <text
        x={badgeX + 7}
        y={y + 11}
        dominantBaseline="middle"
        fontSize={12}
        fontWeight={600}
        fill={color}
      >
        {text}
      </text>
    </g>
  );
}
