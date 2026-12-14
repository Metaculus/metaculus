import { faEllipsis } from "@fortawesome/free-solid-svg-icons";
import { area, curveStepAfter, line, scaleLinear } from "d3";
import { isNil } from "lodash";
import type { ReactNode } from "react";

import { METAC_COLORS } from "@/constants/colors";
import { TimelineChartZoomOption } from "@/types/charts";
import { ChoiceItem } from "@/types/choices";
import { ForecastAvailability, QuestionType, Scaling } from "@/types/question";
import { ThemeColor } from "@/types/theme";
import { getAxisRightPadding } from "@/utils/charts/axis";
import { buildMultipleChoiceChartData } from "@/utils/charts/multiple_choice";
import { pickHighestContrastTextColor } from "@/utils/core/colors";
import { getPredictionDisplayValue } from "@/utils/formatters/prediction";
import { truncateLabel } from "@/utils/formatters/string";
import { chartFont, interFont, interText } from "@/utils/og/fonts.server";
import { measureWidth } from "@/utils/og/measure.server";
import { SvgText } from "@/utils/og/svg_text";
import { themeColor } from "@/utils/og/theme";

import { OgAvailabilityOverlay } from "./availability_overlay";
import { OgContext } from "./context";
import { FaIcon } from "./icons";

// MultipleChoiceTile as a wide embed renders it: legend and chart side by side.
export const MC_TILE_GAP = 20;
const LEGEND_ROW_GAP = 10;
const TICK_FONT_SIZE = 10;
const Y_LABEL_BASELINE_OFFSET = 3.55;
const X_LABEL_BASELINE_OFFSET = 8.55;
const TICK_SIZE = 5;
const BASE_BOTTOM_PADDING = 20;
const EMBED_BOTTOM_PADDING = BASE_BOTTOM_PADDING - 6;
const EMBED_X_LABEL_DX = 16;
const EMBED_Y_LABEL_NUDGE = 6;
const CHIP_HEIGHT = 16;
const CHIP_FONT_SIZE = 12;
const CHIP_TEXT_PADDING = 4;
const CHIP_LINE_WIDTH = 8;
const RESOLUTION_TEXT_LIMIT = 24;
// Chromium's dominant-baseline: middle sits half an x-height above the
// alphabetic baseline (Inter x-height 1118/2048).
const MIDDLE_BASELINE_SHIFT = (1118 / 2048) * 0.5;

export function OgMultipleChoiceLegend({
  choices,
  visibleChoicesCount,
  questionType,
  ctx,
}: {
  choices: ChoiceItem[];
  visibleChoicesCount: number;
  questionType?: QuestionType;
  ctx: OgContext;
}) {
  const visible = choices.slice(0, visibleChoicesCount);
  const otherCount = choices.length - visible.length;
  return (
    <div
      style={{ display: "flex", flexDirection: "column", gap: LEGEND_ROW_GAP }}
    >
      {visible.map((choice) => (
        <OgChoiceOption
          key={choice.choice}
          choice={choice}
          questionType={questionType}
          ctx={ctx}
        />
      ))}
      {otherCount > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            color: ctx.color("gray", 600),
          }}
        >
          {/* The embed sizes this icon by its 22px font, in a 24px box. */}
          <div style={{ display: "flex", height: 24, paddingRight: 14 }}>
            <FaIcon
              icon={faEllipsis}
              size={22}
              color={ctx.color("gray", 600)}
            />
          </div>
          <div
            style={{
              ...interText(14, 400, 16),
              marginLeft: -2,
              paddingRight: 6,
              whiteSpace: "nowrap",
            }}
          >
            {ctx.t("otherWithCount", { count: otherCount })}
          </div>
        </div>
      )}
    </div>
  );
}

function OgChoiceOption({
  choice,
  questionType,
  ctx,
}: {
  choice: ChoiceItem;
  questionType?: QuestionType;
  ctx: OgContext;
}) {
  const { color } = ctx;
  const values = choice.aggregationValues;
  const value = !isNil(choice.latestValue)
    ? choice.latestValue
    : values[values.length - 1];
  const hasValue = !isNil(value);
  const iconColor = hasValue
    ? themeColor(choice.color, ctx.theme)
    : color("gray", 400);

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        width: "100%",
        minWidth: 0,
        paddingLeft: 2,
        color: hasValue ? color("gray", 900) : color("gray", 800),
      }}
    >
      <div style={{ display: "flex", paddingRight: 12 }}>
        <div
          style={{
            width: 12,
            height: 12,
            borderRadius: 9999,
            backgroundColor: iconColor,
          }}
        />
      </div>
      <div
        style={{
          ...interText(14, 400, 16),
          flex: 1,
          minWidth: 0,
          marginLeft: -2,
          paddingRight: 10,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {choice.choice}
      </div>
      {isNil(choice.resolution) ? (
        <div
          style={{
            ...interText(14, 400, 16, { tabularNums: true }),
            flexShrink: 0,
            marginLeft: -2,
            opacity: hasValue ? 1 : 0.3,
          }}
        >
          {getPredictionDisplayValue(value, {
            questionType: questionType ?? QuestionType.Binary,
            scaling: choice.scaling ?? {
              range_min: 0,
              range_max: 1,
              zero_point: null,
            },
            actual_resolve_time: choice.actual_resolve_time ?? null,
            emptyLabel: "N/A",
          })}
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 2,
            flexShrink: 0,
            marginLeft: -2,
            ...interText(14, 500, 16, { tabularNums: true }),
            whiteSpace: "nowrap",
          }}
        >
          <ResolutionIcon
            color={
              questionType === QuestionType.Date
                ? themeColor(choice.color, ctx.theme)
                : color("purple", 800)
            }
          />
          <div style={{ whiteSpace: "pre", textAlign: "right" }}>
            {splitResolution(choice.displayedResolution)}
          </div>
        </div>
      )}
    </div>
  );
}

// ChoiceOption keeps long resolutions on two lines.
function splitResolution(displayed: ChoiceItem["displayedResolution"]) {
  const text = String(displayed);
  const words = text.split(" ");
  const outOfBounds = ["above", "below"].includes(
    words[0]?.toLowerCase() ?? ""
  );
  return (
    words
      .map((word, index) =>
        (outOfBounds && index === 0) ||
        (!outOfBounds && index === 1 && text.length > 15)
          ? word + "\n"
          : word
      )
      .join(" ")
      // white-space: pre keeps the space that now starts the second line;
      // satori trims it unless it's non-breaking.
      .replace(/\n /g, "\n\u00a0")
  );
}

function ResolutionIcon({ color }: { color: string }) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none">
      <path
        stroke={color}
        strokeWidth={1.5}
        d="M8 3.81 12.19 8 8 12.19 3.81 8z"
      />
    </svg>
  );
}

type StackSeries = {
  choice: string;
  color: ThemeColor;
  points: { x: number; y0: number; y1: number; defined: boolean }[];
  resolutionPoint?: { x?: number; y: number };
};

/** MultipleChoiceChart (embedded): stacked step areas per choice. */
export async function buildMultipleChoiceChart({
  choices,
  timestamps,
  width,
  height,
  actualCloseTime,
  openTime,
  scaling,
  forecastAvailability,
  hideCP = false,
  ctx,
}: {
  choices: ChoiceItem[];
  timestamps: number[];
  width: number;
  height: number;
  actualCloseTime?: number | null;
  openTime?: number;
  scaling?: Scaling;
  forecastAvailability?: ForecastAvailability;
  hideCP?: boolean;
  ctx: OgContext;
}): Promise<ReactNode> {
  const { color, theme } = ctx;
  const chartWidth = Math.round(width);
  const isEmptyDomain =
    !!forecastAvailability?.isEmpty || !!forecastAvailability?.cpRevealsOn;
  const { xScale, yScale, graphs, xDomain, yDomain } =
    buildMultipleChoiceChartData({
      timestamps,
      choiceItems: choices,
      width: chartWidth,
      height,
      zoom: TimelineChartZoomOption.All,
      scaling,
      actualCloseTime,
      extraTheme: {},
      hideCP,
      isAggregationsEmpty: isEmptyDomain,
      openTime,
    });
  const hasUserForecasts = choices.some((c) => c.userTimestamps.length > 0);

  const { rightPadding, MIN_RIGHT_PADDING } = getAxisRightPadding(
    yScale,
    TICK_FONT_SIZE
  );
  const rightPad = Math.max(rightPadding, MIN_RIGHT_PADDING);
  const plotRight = chartWidth - rightPad;
  const plotBottom = height - EMBED_BOTTOM_PADDING;
  const [xMin, xMax] = xDomain as [number, number];
  const [yA, yB] = yDomain as [number, number];
  const x = scaleLinear().domain([xMin, xMax]).range([0, plotRight]);
  const y = scaleLinear().domain([yA, yB]).range([plotBottom, 0]);

  const series = stackSeries(
    graphs
      .filter((g) => g.active)
      .map((g) => ({
        choice: g.choice,
        color: g.color,
        line: g.line,
        resolutionPoint: g.resolutionPoint,
      }))
  );

  const isDark = theme === "dark";
  const fillOpacity = isDark ? 0.4 : 0.5;
  const showStack = !hideCP && !isEmptyDomain;
  const px = (value: number) =>
    Math.max(-20, Math.min(chartWidth + 20, x(value)));
  const areaPath = (s: StackSeries) =>
    area<StackSeries["points"][number]>()
      .defined((p) => p.defined)
      .x((p) => px(p.x))
      .y0((p) => y(p.y0))
      .y1((p) => y(p.y1))
      .curve(curveStepAfter)(s.points) ?? "";
  const topPath = (s: StackSeries) =>
    line<StackSeries["points"][number]>()
      .defined((p) => p.defined)
      .x((p) => px(p.x))
      .y((p) => y(p.y1))
      .curve(curveStepAfter)(s.points) ?? "";

  const showXLabels = !((hideCP && !hasUserForecasts) || isEmptyDomain);
  // Victory drops tick values outside the domain before formatting, so the
  // label index (which thins labels) counts from the first visible tick.
  const xTicks = xScale.ticks
    .filter((tick) => tick >= xMin && tick <= xMax)
    .map((tick, index) => {
      const text = xScale.tickFormat(tick, index);
      const tx = x(tick) + EMBED_X_LABEL_DX;
      const estimated = (text.length * TICK_FONT_SIZE) / 2;
      const anchor: "start" | "middle" | "end" =
        tx - estimated < 0
          ? "start"
          : tx > chartWidth - estimated
            ? "end"
            : "middle";
      return { text, tx, anchor };
    })
    .filter((tick) => !!tick.text);

  const chips = showStack
    ? await Promise.all(
        graphs
          .filter((g) => g.active && g.resolutionPoint)
          .map(async (g) => {
            const point = g.resolutionPoint as { x?: number; y: number };
            if (isNil(point.x) || isNil(point.y)) return null;
            const text = truncateLabel(g.choice, RESOLUTION_TEXT_LIMIT);
            const textWidth =
              (await measureWidth(
                <div
                  style={{
                    ...interFont(CHIP_FONT_SIZE, 400),
                    whiteSpace: "nowrap",
                  }}
                >
                  {text}
                </div>
              )) + CHIP_TEXT_PADDING;
            const sx = x(point.x);
            const sy = y(point.y);
            const chipX =
              CHIP_LINE_WIDTH * 3 > textWidth
                ? sx - textWidth / 2
                : sx - textWidth + CHIP_LINE_WIDTH;
            const chartArea = height - BASE_BOTTOM_PADDING;
            const chipY = Math.min(
              chartArea - CHIP_HEIGHT,
              sy - CHIP_HEIGHT / 2
            );
            const textY =
              chipY === chartArea - CHIP_HEIGHT ? chipY + CHIP_HEIGHT / 2 : sy;
            const fill = themeColor(g.color, theme);
            return {
              text,
              x: chipX,
              y: chipY,
              width: textWidth,
              textX: chipX + textWidth / 2,
              textY,
              fill,
              textColor: pickHighestContrastTextColor(fill),
            };
          })
      )
    : [];

  return (
    <div style={{ display: "flex", position: "relative", width, height }}>
      <svg
        width={chartWidth}
        height={height}
        viewBox={`0 0 ${chartWidth} ${height}`}
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <defs>
          <clipPath id="mc-plot">
            <rect x={0} y={0} width={plotRight} height={plotBottom} />
          </clipPath>
          {series.map((s, i) =>
            s.resolutionPoint ? (
              <linearGradient
                key={s.choice}
                id={`mc-gradient-${i}`}
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1="0"
                x2={chartWidth}
                y2="0"
              >
                <stop
                  offset="0.3"
                  stopColor={themeColor(s.color, theme)}
                  stopOpacity={fillOpacity}
                />
                <stop
                  offset="1"
                  stopColor={themeColor(s.color, theme)}
                  stopOpacity={1}
                />
              </linearGradient>
            ) : null
          )}
        </defs>
        {(isEmptyDomain || hideCP) &&
          yScale.ticks.map((tick) => (
            <line
              key={tick}
              x1={0}
              x2={plotRight}
              y1={y(tick)}
              y2={y(tick)}
              stroke={color("gray", 300)}
              strokeWidth={1}
              strokeDasharray="2, 3"
            />
          ))}
        {showStack && (
          <g clipPath="url(#mc-plot)">
            {series
              .map((s, i) => (
                <g key={s.choice}>
                  <path
                    d={areaPath(s)}
                    fill={
                      s.resolutionPoint
                        ? `url(#mc-gradient-${i})`
                        : themeColor(s.color, theme)
                    }
                    fillOpacity={s.resolutionPoint ? 1 : fillOpacity}
                    stroke="none"
                  />
                  <path
                    d={topPath(s)}
                    fill="none"
                    stroke={color("gray", 0)}
                    strokeWidth={1}
                  />
                </g>
              ))
              .reverse()}
          </g>
        )}
        {chips.map((chip) =>
          chip ? (
            <rect
              key={chip.text}
              x={chip.x}
              y={chip.y}
              width={chip.width}
              height={CHIP_HEIGHT}
              fill={chip.fill}
              stroke={
                isDark
                  ? METAC_COLORS.purple["800"].dark
                  : METAC_COLORS.gray["0"].DEFAULT
              }
              strokeWidth={1}
              rx={2}
              ry={2}
            />
          ) : null
        )}
      </svg>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: chartWidth,
          height,
          display: "flex",
        }}
      >
        {yScale.ticks.map((tick, index) => {
          const text = yScale.tickFormat(tick, index);
          const nudge =
            text === "100%"
              ? EMBED_Y_LABEL_NUDGE
              : text === "0%"
                ? -EMBED_Y_LABEL_NUDGE
                : 0;
          return (
            <SvgText
              key={tick}
              x={plotRight + (rightPad - 4) + TICK_SIZE}
              y={y(tick) + Y_LABEL_BASELINE_OFFSET + nudge}
              fontSize={TICK_FONT_SIZE}
              anchor="end"
              style={{
                ...chartFont(TICK_FONT_SIZE),
                color: color("gray", 700),
              }}
            >
              {text}
            </SvgText>
          );
        })}
        {showXLabels &&
          xTicks.map((tick) => (
            <SvgText
              key={tick.tx}
              x={tick.tx}
              y={plotBottom + TICK_SIZE + X_LABEL_BASELINE_OFFSET}
              fontSize={TICK_FONT_SIZE}
              anchor={tick.anchor}
              style={{
                ...chartFont(TICK_FONT_SIZE),
                color: color("gray", 700),
              }}
            >
              {tick.text}
            </SvgText>
          ))}
        {chips.map((chip) =>
          chip ? (
            <SvgText
              key={chip.text}
              x={chip.textX}
              y={chip.textY + MIDDLE_BASELINE_SHIFT * CHIP_FONT_SIZE}
              fontSize={CHIP_FONT_SIZE}
              anchor="middle"
              style={{
                ...interFont(CHIP_FONT_SIZE, 400),
                color: chip.textColor,
              }}
            >
              {chip.text}
            </SvgText>
          ) : null
        )}
      </div>
      <OgAvailabilityOverlay
        availability={forecastAvailability}
        width={width}
        height={height}
        fontSize={14}
        lineHeight={20}
        maxWidth={300}
        ctx={ctx}
      />
    </div>
  );
}

// VictoryStack: each choice's band sits on the sum of the ones before it.
function stackSeries(
  graphs: {
    choice: string;
    color: ThemeColor;
    line: { x: number; y: number | null }[];
    resolutionPoint?: { x?: number; y: number };
  }[]
): StackSeries[] {
  const xs = Array.from(
    new Set(graphs.flatMap((g) => g.line.map((p) => p.x)))
  ).sort((a, b) => a - b);
  const cumulative = xs.map(() => 0);
  return graphs.map((g) => {
    // Each band holds its last value at or before `at`; xs is sorted, so
    // one cursor walks the line once.
    let cursor = 0;
    let value: number | null | undefined;
    const points = xs.map((at, i) => {
      for (let p = g.line[cursor]; p && p.x <= at; p = g.line[++cursor]) {
        value = p.y;
      }
      const y0 = cumulative[i] ?? 0;
      const y1 = y0 + (value ?? 0);
      cumulative[i] = y1;
      return { x: at, y0, y1, defined: !isNil(value) };
    });
    return {
      choice: g.choice,
      color: g.color,
      points,
      resolutionPoint: g.resolutionPoint,
    };
  });
}
