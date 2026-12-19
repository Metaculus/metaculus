import { scaleLinear } from "d3";
import { isNil } from "lodash";
import type { ReactNode } from "react";

import {
  EmbedSize,
  getEmbedChartHeight,
} from "@/app/(embed)/questions/helpers/embed_chart_height";
import { CHART_DASH } from "@/constants/chart_dash";
import { CHART_POINT_SIZE, CHART_STROKE_WIDTH } from "@/constants/chart_stroke";
import { GroupOfQuestionsPost } from "@/types/post";
import { QuestionWithNumericForecasts } from "@/types/question";
import { getAxisRightPadding } from "@/utils/charts/axis";
import {
  buildFanChartData,
  FanGraphPoint,
  getEmbedFanLegendItems,
  getEvenTicks,
  NormalizedFanDatum,
  normalizeGroupFanOptions,
  thinFanAxisLabels,
} from "@/utils/charts/fan";
import { chartFont, interFont, interText } from "@/utils/og/fonts.server";
import { measureHeight, measureWidth } from "@/utils/og/measure.server";
import { SvgText } from "@/utils/og/svg_text";
import { getGroupForecastAvailability } from "@/utils/questions/forecastAvailability";

import { OgContext } from "./context";
import { overflowSvgProps } from "./overflow_svg";

// FanChart as the embed renders it (isEmbedded, default variant): a legend
// of the first, middle and last option over a category chart.
const TICK_FONT_SIZE = 10;
const PADDING = { left: 10, top: 10, bottom: 20 };
const MIN_RIGHT_PADDING = 35;
const X_DOMAIN_PADDING = 16;
const POINT_SIZE = 8;
const RESOLUTION_SIZE = CHART_POINT_SIZE.resolutionDiamond;
// VictoryLabel's baseline offsets at 10px: verticalAnchor "middle" for the
// y axis and "start" below the x axis.
const Y_LABEL_BASELINE_OFFSET = 3.55;
const X_LABEL_BASELINE_OFFSET = 8.55;
const LEGEND_GAP = 10;

type Options = NormalizedFanDatum[];

/**
 * Plot area for fan-graph groups (FanChart as the embed renders it).
 * `headerHeight` is the scaled header height the embed measures; the chart
 * height also depends on the fan legend, so it is derived here.
 */
export async function buildFanPlot({
  post,
  width,
  headerHeight,
  size,
  ctx,
}: {
  post: GroupOfQuestionsPost<QuestionWithNumericForecasts>;
  width: number;
  headerHeight: number;
  size: EmbedSize;
  ctx: OgContext;
}): Promise<ReactNode> {
  const group = post.group_of_questions;
  const options = normalizeGroupFanOptions(group);

  // The embed measures the legend and re-renders with the resulting chart
  // height until both settle.
  let legendHeight = 0;
  let height = 0;
  let legendItems: LegendItem[] = [];
  for (let pass = 0; pass < 3; pass++) {
    height = getEmbedChartHeight({
      post,
      ogMode: true,
      size,
      headerHeight,
      legendHeight,
    });
    const { yScale } = buildFanChartData({ options, height });
    legendItems = getEmbedFanLegendItems(options, yScale.tickFormat);
    const measured = legendItems.length
      ? Math.round(
          await measureHeight(
            <OgFanLegend items={legendItems} ctx={ctx} />,
            width
          )
        )
      : 0;
    if (measured === legendHeight) break;
    legendHeight = measured;
  }

  const charWidth = await getTickCharWidth();

  return (
    <div style={{ display: "flex", flexDirection: "column", width }}>
      {legendItems.length > 0 && (
        <div
          style={{ display: "flex", flexDirection: "column", marginBottom: 10 }}
        >
          <OgFanLegend items={legendItems} ctx={ctx} />
        </div>
      )}
      <OgFanChart
        options={options}
        group={group}
        width={width}
        height={height}
        charWidth={charWidth}
        ctx={ctx}
      />
    </div>
  );
}

type LegendItem = { name: string; valueText: string };

function OgFanLegend({ items, ctx }: { items: LegendItem[]; ctx: OgContext }) {
  const { color } = ctx;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "row",
        flexWrap: "wrap",
        gap: LEGEND_GAP,
      }}
    >
      {items.map((item) => (
        <div
          key={item.name}
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            boxSizing: "border-box",
            padding: "8px 12px",
            border: `1px solid ${color("olive", 400)}`,
            borderRadius: 4,
            ...interText(14, 500, 20),
            color: color("olive", 800),
          }}
        >
          <div style={{ display: "flex", whiteSpace: "nowrap" }}>
            {item.name}
          </div>
          <div
            style={{
              display: "flex",
              whiteSpace: "nowrap",
              ...interText(14, 400, 20),
              color: color("gray", 800),
            }}
          >
            {item.valueText}
          </div>
        </div>
      ))}
    </div>
  );
}

const CHAR_WIDTH_SAMPLE =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
let charWidthPromise: Promise<number> | null = null;

// calculateCharWidth: the sample's rounded offsetWidth in the page's body
// font (Inter 400) at the tick label size.
function getTickCharWidth(): Promise<number> {
  charWidthPromise ??= measureWidth(
    <div
      style={{
        display: "flex",
        whiteSpace: "nowrap",
        ...interFont(TICK_FONT_SIZE, 400),
      }}
    >
      {CHAR_WIDTH_SAMPLE}
    </div>
  )
    .then((w) => Math.round(w) / CHAR_WIDTH_SAMPLE.length)
    .catch((error) => {
      charWidthPromise = null;
      throw error;
    });
  return charWidthPromise;
}

function OgFanChart({
  options,
  group,
  width,
  height,
  charWidth,
  ctx,
}: {
  options: Options;
  group: GroupOfQuestionsPost<QuestionWithNumericForecasts>["group_of_questions"];
  width: number;
  height: number;
  charWidth: number;
  ctx: OgContext;
}) {
  const { color } = ctx;
  // Victory draws at the container's offsetWidth, and its svg scales that
  // drawing uniformly into the container's actual width.
  const chartWidth = Math.round(width);
  const scale = width / chartWidth;
  const svgBox = { width, height: height * scale };
  const {
    communityLines,
    communityAreas,
    communityPoints,
    resolutionPoints,
    emptyPoints,
    yScale,
    yDomain,
  } = buildFanChartData({ options, height });
  const forecastAvailability = getGroupForecastAvailability(group.questions);

  const { rightPadding } = getAxisRightPadding(yScale, TICK_FONT_SIZE);
  const right = Math.max(rightPadding, MIN_RIGHT_PADDING, 28);
  const plotLeft = PADDING.left;
  const plotRight = chartWidth - right;
  const plotTop = PADDING.top;
  const plotBottom = height - PADDING.bottom;

  const names = options.map((o) => o.name);
  const categories = Array.from(new Set(names));
  const categoryIndex = new Map(categories.map((name, i) => [name, i + 1]));
  const x = categoryScale(categories.length, plotLeft, plotRight);
  const px = (name: string) => x(categoryIndex.get(name) ?? 1);
  const y = scaleLinear().domain(yDomain).range([plotBottom, plotTop]);
  // Scatter points outside the y domain are dropped (formatDataFromDomain).
  const [yLo, yHi] = [Math.min(...yDomain), Math.max(...yDomain)];
  const inDomain = (value: number) =>
    Number.isFinite(value) && value >= yLo && value <= yHi;

  const gridTicks = getEvenTicks(yDomain, 5);
  const labelTicks = getEvenTicks(yDomain, 3);
  const xLabels = thinFanAxisLabels(names, chartWidth, charWidth);

  const palette = {
    area: color("olive", 500),
    line: color("olive", 800),
    point: color("olive", 800),
    resolution: color("purple", 800),
    background: color("gray", 0),
  };
  const showPoints = !forecastAvailability.cpRevealsOn;
  const plotClip = {
    x: plotLeft,
    y: plotTop,
    width: plotRight - plotLeft,
    height: plotBottom - plotTop,
  };
  const tickStyle = {
    ...chartFont(TICK_FONT_SIZE),
    color: color("gray", 600),
  };

  const outOfRange = resolutionPoints.filter(
    (point) => point.placement === "below" || point.placement === "above"
  );

  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        width,
        height,
      }}
    >
      {/* The chart svg clips (y labels included); the x axis and
          out-of-range markers sit in an unclipped portal above it. */}
      <div
        style={{
          display: "flex",
          position: "absolute",
          left: 0,
          top: 0,
          ...svgBox,
          overflow: "hidden",
        }}
      >
        <svg
          {...svgBox}
          viewBox={`0 0 ${chartWidth} ${height}`}
          style={{ position: "absolute", left: 0, top: 0 }}
        >
          <defs>
            <clipPath id="fan-plot">
              <rect {...plotClip} />
            </clipPath>
            <linearGradient
              id="fan-closed"
              x1="2.95811"
              y1="158"
              x2="2.95811"
              y2="-2.10106"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#C8CCCE" />
              <stop offset="1" stopColor="white" stopOpacity="0" />
            </linearGradient>
          </defs>
          {gridTicks.map((tick) => (
            <line
              key={tick}
              x1={plotRight}
              x2={plotLeft}
              y1={y(tick)}
              y2={y(tick)}
              stroke={color("gray", 400)}
              strokeWidth={CHART_STROKE_WIDTH.grid}
              strokeDasharray={CHART_DASH.grid.replace(" ", ", ")}
            />
          ))}
          <g clipPath="url(#fan-plot)">
            {communityAreas.map((points, index) => {
              if (!points || points.length < 2) return null;
              const [a, b] = points as [
                (typeof points)[number],
                (typeof points)[number],
              ];
              if ([a.y, a.y0, b.y, b.y0].some(isNil)) return null;
              const d = `M${px(a.x)},${y(a.y as number)}L${px(b.x)},${y(b.y as number)}L${px(b.x)},${y(b.y0 as number)}L${px(a.x)},${y(a.y0 as number)}Z`;
              return (
                <path
                  key={`area-${index}`}
                  d={d}
                  fill={palette.area}
                  stroke={palette.area}
                  opacity={0.3}
                />
              );
            })}
            {communityLines.map((points, index) => {
              if (!points || points.length < 2) return null;
              const [a, b] = points as [
                (typeof points)[number],
                (typeof points)[number],
              ];
              if (isNil(a.y) || isNil(b.y)) return null;
              return (
                <path
                  key={`line-${index}`}
                  d={`M${px(a.x)},${y(a.y)}L${px(b.x)},${y(b.y)}`}
                  fill="none"
                  stroke={palette.line}
                  strokeWidth={1}
                />
              );
            })}
          </g>
          {showPoints &&
            communityPoints
              .filter((point) => inDomain(point.y))
              .map((point, index) => (
                <rect
                  key={`point-${index}`}
                  x={px(point.x) - POINT_SIZE / 2}
                  y={y(point.y) - POINT_SIZE / 2}
                  width={POINT_SIZE}
                  height={POINT_SIZE}
                  fill={palette.point}
                />
              ))}
          {resolutionPoints
            .filter(
              (point) =>
                point.placement !== "below" &&
                point.placement !== "above" &&
                inDomain(point.y)
            )
            .map((point, index) => (
              <ResolvedPoint
                key={`resolved-${index}`}
                cx={px(point.x)}
                cy={y(point.y)}
                stroke={palette.resolution}
                background={palette.background}
              />
            ))}
          {emptyPoints
            .filter((point) => inDomain(point.y))
            .map((point, index) =>
              point.unsuccessfullyResolved ? (
                <AnnulledPoint
                  key={`empty-${index}`}
                  cx={px(point.x)}
                  cy={y(point.y)}
                  height={height}
                  ctx={ctx}
                />
              ) : (
                <line
                  key={`empty-${index}`}
                  x1={px(point.x)}
                  x2={px(point.x)}
                  y1={0}
                  y2={height - PADDING.bottom}
                  stroke="url(#fan-closed)"
                  strokeWidth={1}
                />
              )
            )}
        </svg>
        {labelTicks.map((tick, index) => (
          <SvgText
            key={`y-${index}`}
            x={(plotRight + 10) * scale}
            y={(y(tick) + Y_LABEL_BASELINE_OFFSET) * scale}
            fontSize={TICK_FONT_SIZE}
            style={tickStyle}
          >
            {yScale.tickFormat(tick, index)}
          </SvgText>
        ))}
      </div>
      {outOfRange.length > 0 && (
        <svg
          {...overflowSvgProps({
            viewWidth: chartWidth,
            viewHeight: height,
            boxWidth: svgBox.width,
            boxHeight: svgBox.height,
          })}
        >
          {outOfRange.map((point, index) => {
            const value = point.placement === "below" ? 0 : 1;
            if (!inDomain(value)) return null;
            return (
              <OutOfRangeDiamond
                key={`oob-${index}`}
                point={point}
                cx={px(point.x)}
                cy={y(value)}
                ctx={ctx}
              />
            );
          })}
        </svg>
      )}
      <div
        style={{
          display: "flex",
          position: "absolute",
          left: 0,
          top: 0,
          ...svgBox,
        }}
      >
        {xLabels.map((label, index) =>
          label ? (
            <SvgText
              key={`x-${index}`}
              x={px(names[index] ?? "") * scale}
              y={(plotBottom + 5 + X_LABEL_BASELINE_OFFSET) * scale}
              fontSize={TICK_FONT_SIZE}
              anchor="middle"
              style={tickStyle}
            >
              {label}
            </SvgText>
          ) : null
        )}
      </div>
    </div>
  );
}

/**
 * Victory's category x scale: categories sit at 1..n, padded by
 * domainPadding pixels on each side without crossing zero.
 */
function categoryScale(count: number, left: number, right: number) {
  let min = 1;
  let max = Math.max(count, 1);
  if (min === max) {
    min -= 1e-10;
    max += 1e-10;
  }
  const rangeExtent = right - left;
  const pad = X_DOMAIN_PADDING;
  const paddedRangeExtent = Math.max(rangeExtent - 2 * pad, 1);
  const simplePadding =
    (((max - min) / paddedRangeExtent) * rangeExtent * pad) / rangeExtent;
  let domainMin = min - simplePadding;
  let domainMax = max + simplePadding;
  if (domainMin <= 0) {
    const clampMin = (value: number) => (value <= 0 ? 0 : value);
    const initial = ((max - min) * pad) / rangeExtent;
    const adjusted = [clampMin(min - initial), max + initial] as const;
    const final = ((adjusted[1] - adjusted[0]) * pad) / rangeExtent;
    domainMin = clampMin(min - final);
    domainMax = max + final;
  }
  return scaleLinear().domain([domainMin, domainMax]).range([left, right]);
}

/** FanPoint's resolved diamond. */
function ResolvedPoint({
  cx,
  cy,
  stroke,
  background,
}: {
  cx: number;
  cy: number;
  stroke: string;
  background: string;
}) {
  const inner = RESOLUTION_SIZE - 2;
  return (
    <g transform={`rotate(45, ${cx}, ${cy})`}>
      <rect
        x={cx - RESOLUTION_SIZE / 2}
        y={cy - RESOLUTION_SIZE / 2}
        width={RESOLUTION_SIZE}
        height={RESOLUTION_SIZE}
        fill={background}
      />
      <rect
        x={cx - inner / 2}
        y={cy - inner / 2}
        width={inner}
        height={inner}
        fill={background}
        stroke={stroke}
        strokeWidth={CHART_STROKE_WIDTH.resolutionDiamond}
      />
    </g>
  );
}

/** FanPoint's annulled marker: a crossed circle on a full-height rule. */
function AnnulledPoint({
  cx,
  cy,
  height,
  ctx,
}: {
  cx: number;
  cy: number;
  height: number;
  ctx: OgContext;
}) {
  const xSize = 3;
  const mark = ctx.color("purple", 700);
  return (
    <g>
      <line
        x1={cx}
        x2={cx}
        y1={height * 0.05}
        y2={height - PADDING.bottom}
        stroke={ctx.color("purple", 300)}
        strokeWidth={1}
      />
      <circle cx={cx} cy={cy} r={8} fill="none" stroke={mark} strokeWidth={1} />
      <g stroke={mark} strokeWidth={1.5}>
        <line x1={cx - xSize} y1={cy - xSize} x2={cx + xSize} y2={cy + xSize} />
        <line x1={cx + xSize} y1={cy - xSize} x2={cx - xSize} y2={cy + xSize} />
      </g>
    </g>
  );
}

/** ResolutionDiamond for a resolution outside the y range. */
function OutOfRangeDiamond({
  point,
  cx,
  cy,
  ctx,
}: {
  point: FanGraphPoint;
  cx: number;
  cy: number;
  ctx: OgContext;
}) {
  const above = point.placement === "above";
  const dark = ctx.color("purple", 800);
  const light = ctx.color("purple", 500);
  return (
    <g
      transform={`translate(${cx}, ${above ? cy - 5 : cy + 5}) rotate(${above ? 180 : 0})`}
    >
      <g transform="translate(-7,-12)">
        <path
          d="M12.2324 7L7 12.2324L1.76758 7L7 1.76758L12.2324 7Z"
          strokeWidth={2.5}
          stroke={dark}
          fill={ctx.color("gray", 0)}
        />
        <path
          d="M6.53516 18.7148L1.28516 13.4648C1.01172 13.2188 1.01172 12.8086 1.28516 12.5352C1.53125 12.2891 1.94141 12.2891 2.21484 12.5352L7 17.3477L11.7852 12.5625C12.0312 12.2891 12.4414 12.2891 12.7148 12.5625C12.9609 12.8086 12.9609 13.2188 12.7148 13.4648L7.4375 18.7148C7.19141 18.9883 6.78125 18.9883 6.53516 18.7148Z"
          fill={dark}
        />
        <path
          d="M6.53516 23.7148L1.28516 18.4648C1.01172 18.2188 1.01172 17.8086 1.28516 17.5352C1.53125 17.2891 1.94141 17.2891 2.21484 17.5352L7 22.3477L11.7852 17.5625C12.0312 17.2891 12.4414 17.2891 12.7148 17.5625C12.9609 17.8086 12.9609 18.2188 12.7148 18.4648L7.4375 23.7148C7.19141 23.9883 6.78125 23.9883 6.53516 23.7148Z"
          fill={light}
        />
      </g>
    </g>
  );
}
