"use client";

import { type PointerEvent, useId, useMemo, useState } from "react";

import { METAC_COLORS } from "@/constants/colors";
import useAppTheme from "@/hooks/use_app_theme";
import useContainerSize from "@/hooks/use_container_size";

import { formatSignedPercent } from "../../jobs/helpers/format";
import {
  BASE_YEAR,
  type ChangeValue,
  niceTicks,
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

type EndLabel = {
  key: string;
  text: string;
  y: number;
  fill: string;
  bold?: boolean;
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

function textWidth(text: string, fontSize: number) {
  return text.length * fontSize * 0.58;
}

export function StateForecastChart({
  history,
  targetYear,
  forecast,
  forecastLevel,
  projection,
  regionLabel,
  locale,
  levelUnitLabel,
  labels,
  ariaLabel,
}: Props) {
  const { ref, width, height } = useContainerSize<HTMLDivElement>();
  const { getThemeColor } = useAppTheme();
  const gradientId = `state-forecast-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [hoverYear, setHoverYear] = useState<number | null>(null);

  const colors = {
    grid: getThemeColor(METAC_COLORS.gray["400"]),
    history: getThemeColor(METAC_COLORS.gray["500"]),
    note: getThemeColor(METAC_COLORS.gray["700"]),
    divider: getThemeColor(METAC_COLORS.blue["600"]),
    quartile: getThemeColor(METAC_COLORS.blue["700"]),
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

  const layout = useMemo(() => {
    if (!width || !height) return null;
    const compact = width < 420;
    const labelSize = compact ? 11 : 12;

    const endTexts = [
      forecast ? regionLabel : null,
      forecast?.upper != null ? formatSignedPercent(forecast.upper) : null,
      forecast?.lower != null ? formatSignedPercent(forecast.lower) : null,
      projection?.label ?? null,
    ].filter((text): text is string => text != null);
    const gutter = Math.min(
      LABEL_GAP +
        Math.max(0, ...endTexts.map((t) => textWidth(t, labelSize))) +
        4,
      width * (compact ? 0.5 : 0.38)
    );

    const left = PAD_LEFT;
    const right = width - gutter;
    const top = PAD_TOP;
    const bottom = height - PAD_BOTTOM;
    const x0 = history[0]?.year ?? BASE_YEAR;
    const x = (year: number) =>
      left + ((year - x0) / Math.max(1, targetYear - x0)) * (right - left);

    const others = [
      0,
      ...(forecast
        ? [forecast.median, forecast.lower, forecast.upper].filter(
            (v): v is number => v != null
          )
        : []),
      ...(projection ? [projection.value] : []),
    ];
    // A history value more than twice everything else runs off the top
    // (unemployment insurance in 2020), with its number written beside it.
    const peak = history.reduce<ChartHistoryPoint | null>(
      (best, point) =>
        best == null || point.value > best.value ? point : best,
      null
    );
    const restMax = Math.max(
      ...others,
      ...history.filter((p) => p !== peak).map((p) => p.value)
    );
    const outlier =
      peak && peak.value > 0 && restMax > 0 && peak.value > 2 * restMax
        ? peak
        : null;
    const plotted = [
      ...others,
      ...history.filter((p) => p !== outlier).map((p) => p.value),
    ];
    const ticks = niceTicks(
      Math.min(...plotted),
      Math.max(...plotted),
      compact ? 3 : 4
    );
    const yMin = ticks[0] ?? 0;
    const yMax = ticks.at(-1) ?? 1;
    const y = (value: number) =>
      bottom - ((value - yMin) / (yMax - yMin || 1)) * (bottom - top);

    const pxPerYear = (right - left) / Math.max(1, targetYear - x0);
    const yearStep =
      [2, 3, 5, 10].find(
        (step) => step * pxPerYear >= textWidth("2020", labelSize) + 8
      ) ?? 10;
    const xTicks: number[] = [];
    for (let year = BASE_YEAR; year >= x0; year -= yearStep) {
      xTicks.unshift(year);
    }
    if (targetYear > BASE_YEAR) {
      const last = xTicks.at(-1) ?? BASE_YEAR;
      if ((targetYear - last) * pxPerYear < textWidth("2020", labelSize) + 8) {
        xTicks.pop();
      }
      xTicks.push(targetYear);
    }

    const endLabels = spreadLabels(
      [
        ...(forecast
          ? [
              {
                key: "region",
                text: regionLabel,
                y: y(forecast.median),
                fill: colors.sign,
                bold: true,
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
              },
            ]
          : []),
      ],
      top,
      bottom
    );

    return {
      compact,
      labelSize,
      left,
      right,
      top,
      bottom,
      x,
      y,
      ticks,
      xTicks,
      outlier,
      endLabels,
    };
  }, [
    width,
    height,
    history,
    targetYear,
    forecast,
    projection,
    regionLabel,
    colors.sign,
    colors.quartile,
    colors.history,
  ]);

  const hoverYears = useMemo(
    () => [
      ...history.map((point) => point.year),
      ...(forecast ? [targetYear] : []),
    ],
    [history, forecast, targetYear]
  );

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!layout || hoverYears.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const nearest = hoverYears.reduce((best, year) =>
      Math.abs(layout.x(year) - px) < Math.abs(layout.x(best) - px)
        ? year
        : best
    );
    setHoverYear(nearest);
  };

  const hoverText = (() => {
    if (hoverYear == null) return null;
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
    value === 0 ? "0%" : formatSignedPercent(value, 0);

  return (
    <div ref={ref} className="h-full w-full">
      {layout && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          className="block touch-pan-y select-none"
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHoverYear(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor={colors.history} />
              <stop offset="100%" stopColor={colors.sign} />
            </linearGradient>
            <clipPath id={`${gradientId}-plot`}>
              <rect
                x={0}
                y={layout.top}
                width={width}
                height={layout.bottom - layout.top}
              />
            </clipPath>
          </defs>

          {layout.ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={layout.left}
                x2={layout.right}
                y1={layout.y(tick)}
                y2={layout.y(tick)}
                stroke={colors.grid}
                strokeDasharray="1 5"
                strokeLinecap="round"
              />
              <text
                x={layout.left - 6}
                y={layout.y(tick)}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={layout.labelSize}
                fill={colors.grid}
              >
                {fmtTick(tick)}
              </text>
            </g>
          ))}

          {layout.xTicks.map((year) => (
            <text
              key={year}
              x={layout.x(year)}
              y={height - 8}
              textAnchor="middle"
              fontSize={layout.labelSize}
              fontWeight={year === hoverYear ? 600 : 400}
              fill={year === hoverYear ? colors.note : colors.grid}
            >
              {year}
            </text>
          ))}

          {history.length > 1 && (
            <>
              <line
                x1={layout.x(BASE_YEAR)}
                x2={layout.x(BASE_YEAR)}
                y1={layout.top}
                y2={layout.bottom}
                stroke={colors.divider}
                strokeWidth={1.5}
                strokeDasharray="6 4"
                opacity={0.8}
              />
              {[
                {
                  text: labels.historical,
                  x: (layout.left + layout.x(BASE_YEAR)) / 2,
                },
                {
                  text: labels.forecast,
                  x: (layout.x(BASE_YEAR) + layout.right) / 2,
                },
              ].map(({ text, x }) => (
                <text
                  key={text}
                  x={x}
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
            </>
          )}

          {hoverYear != null && (
            <line
              x1={layout.x(hoverYear)}
              x2={layout.x(hoverYear)}
              y1={layout.top}
              y2={layout.bottom}
              stroke={colors.grid}
              strokeDasharray="4 3"
              opacity={0.75}
            />
          )}

          <g clipPath={`url(#${gradientId}-plot)`}>
            <polyline
              points={history
                .map((p) => `${layout.x(p.year)},${layout.y(p.value)}`)
                .join(" ")}
              fill="none"
              stroke={colors.history}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {history.map((p) => (
              <circle
                key={p.year}
                cx={layout.x(p.year)}
                cy={layout.y(p.value)}
                r={layout.compact ? 2 : 2.5}
                fill={colors.history}
              />
            ))}
          </g>

          {layout.outlier && (
            <text
              x={layout.x(layout.outlier.year) + 6}
              y={layout.top + 10}
              fontSize={11}
              fill={colors.note}
            >
              {`${layout.outlier.year}: ${numberFormat.format(layout.outlier.level)}`}
            </text>
          )}

          {projection && (
            <>
              <line
                x1={layout.x(BASE_YEAR)}
                y1={layout.y(0)}
                x2={layout.x(targetYear)}
                y2={layout.y(projection.value)}
                stroke={colors.history}
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
              <circle
                cx={layout.x(targetYear)}
                cy={layout.y(projection.value)}
                r={3}
                fill={colors.history}
              />
            </>
          )}

          {forecast && (
            <>
              <line
                x1={layout.x(BASE_YEAR)}
                y1={layout.y(0)}
                x2={layout.x(targetYear)}
                y2={layout.y(forecast.median)}
                stroke={`url(#${gradientId})`}
                strokeWidth={2}
              />
              {forecast.lower != null && forecast.upper != null && (
                <g stroke={colors.sign} strokeWidth={2}>
                  <line
                    x1={layout.x(targetYear)}
                    x2={layout.x(targetYear)}
                    y1={layout.y(forecast.lower)}
                    y2={layout.y(forecast.upper)}
                  />
                  {[forecast.lower, forecast.upper].map((value) => (
                    <line
                      key={value}
                      x1={layout.x(targetYear) - 5}
                      x2={layout.x(targetYear) + 5}
                      y1={layout.y(value)}
                      y2={layout.y(value)}
                    />
                  ))}
                </g>
              )}
              <circle
                cx={layout.x(targetYear)}
                cy={layout.y(forecast.median)}
                r={layout.compact ? 5 : 6}
                fill={colors.card}
                stroke={colors.sign}
                strokeWidth={2}
              />
            </>
          )}

          {layout.endLabels.map((label) => (
            <text
              key={label.key}
              x={layout.x(targetYear) + LABEL_GAP}
              y={label.y}
              dominantBaseline="middle"
              fontSize={label.bold ? layout.labelSize : layout.labelSize - 1}
              fontWeight={label.bold ? 700 : 400}
              fill={label.fill}
            >
              {label.text}
            </text>
          ))}

          {hoverText && hoverYear != null && (
            <HoverBadge
              text={hoverText}
              x={layout.x(hoverYear)}
              y={layout.top + 2}
              maxX={width}
              color={colors.note}
              background={colors.card}
              border={colors.grid}
            />
          )}
        </svg>
      )}
    </div>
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
  const badgeWidth = textWidth(text, 12) + 14;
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
