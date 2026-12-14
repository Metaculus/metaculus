import { area, curveStepAfter, line, scaleLinear } from "d3";
import { isNil } from "lodash";

import { buildNumericChartData } from "@/components/charts/helpers";
import { CHART_DASH } from "@/constants/chart_dash";
import {
  Area,
  DEFAULT_TIMELINE_Y_DOMAIN_OPTIONS,
  LinePoint,
  TimelineChartZoomOption,
} from "@/types/charts";
import { QuestionStatus } from "@/types/post";
import { QuestionType, QuestionWithNumericForecasts } from "@/types/question";
import {
  getAxisRightPadding,
  Y_AXIS_LABEL_ANCHOR_OFFSET,
  Y_AXIS_LABEL_RESERVED_PX,
} from "@/utils/charts/axis";
import { getResolutionPoint } from "@/utils/charts/resolution";
import { getPredictionDisplayValue } from "@/utils/formatters/prediction";
import { formatResolution } from "@/utils/formatters/resolution";
import { chartFont, fauxBold } from "@/utils/og/fonts.server";
import { fallbackBoldTextWidth, SvgText } from "@/utils/og/svg_text";
import { getQuestionForecastAvailability } from "@/utils/questions/forecastAvailability";
import { getPostDrivenTime } from "@/utils/questions/helpers";
import { isUnsuccessfullyResolved } from "@/utils/questions/resolution";

import { OgAvailabilityOverlay } from "./availability_overlay";
import { UnitAxisLabel } from "./axis_label";
import { OgContext } from "./context";
import { overflowSvgProps } from "./overflow_svg";

// Mirrors NumericTimeline + NumericChart as the embed renders them for an
// anonymous visitor: no zoom picker, cursor at the latest point.
const TICK_FONT_SIZE = 10;
const BOTTOM_PADDING = 20;
const X_AXIS_OFFSET = BOTTOM_PADDING - 5;
const TICK_SIZE = 5;
// VictoryLabel's baseline offsets at 10px: verticalAnchor "middle" for the
// y axis and "start" below the x axis.
const Y_LABEL_BASELINE_OFFSET = 3.55;
const X_LABEL_BASELINE_OFFSET = 8.55;
const CHIP_HEIGHT = 16;
const CHIP_FONT_SIZE = 12;
const CHIP_LETTER_SPACING_EM = 0.02;
const CHIP_TEXT_PADDING = 6;
const RESOLVED_LABEL_FONT_SIZE = 11;
const CLAMP_MARGIN = 20;

type Props = {
  question: QuestionWithNumericForecasts;
  width: number;
  height: number;
  ctx: OgContext;
};

export function OgTimelineChart({ question, width, height, ctx }: Props) {
  const { color } = ctx;
  const chartWidth = Math.round(width);
  const forecastAvailability = getQuestionForecastAvailability(question);
  const hideCP = !!forecastAvailability.cpRevealsOn;
  const isEmptyDomain =
    !!forecastAvailability.isEmpty || !!forecastAvailability.cpRevealsOn;
  const aggregation =
    question.aggregations[question.default_aggregation_method];
  const actualCloseTime = getPostDrivenTime(question.actual_close_time);
  const resolveTime = question.actual_resolve_time ?? null;
  const isContinuous = question.type !== QuestionType.Binary;

  const resolutionPoint = getTimelineResolutionPoint(question, actualCloseTime);

  const {
    line: cpLine,
    area: cpArea,
    yDomain,
    xDomain,
    xScale,
    yScale,
  } = buildNumericChartData({
    questionType: question.type,
    actualCloseTime,
    scaling: question.scaling,
    height,
    aggregation,
    aggregationIndex: 0,
    width: chartWidth,
    zoom: TimelineChartZoomOption.TwoMonths,
    extraTheme: {},
    isAggregationsEmpty: isEmptyDomain,
    openTime: getPostDrivenTime(question.open_time),
    unit: question.unit,
    forceYTickCount: 5,
    alwaysShowYTicks: true,
    inboundOutcomeCount: question.inbound_outcome_count,
    resolutionPoint,
    yDomainOptions: { source: DEFAULT_TIMELINE_Y_DOMAIN_OPTIONS.source },
  });

  const yLabel =
    question.unit?.length && question.unit.length > 3
      ? question.unit
      : undefined;
  const { rightPadding, MIN_RIGHT_PADDING } = getAxisRightPadding(
    yScale,
    TICK_FONT_SIZE,
    yLabel
  );
  const rightPad = Math.max(rightPadding, MIN_RIGHT_PADDING);
  const boxHeight = chartWidth ? (width / chartWidth) * height : height;
  // The continuous chart card suppresses the "No forecasts yet" text; the
  // overlay leaves room for the (hidden) zoom picker.
  const availabilityOverlay = (
    <OgAvailabilityOverlay
      availability={forecastAvailability}
      showEmpty={false}
      width={width}
      height={boxHeight}
      fontSize={12}
      lineHeight={16}
      paddingTop={24}
      paddingRight={rightPad}
      ctx={ctx}
    />
  );

  // Without ticks there's no chart, but the old embed still drew the reveal
  // date: its overlay sat outside the Victory canvas.
  if (!chartWidth || !xScale.ticks.length || !yScale.ticks.length) {
    return (
      <div style={{ display: "flex", position: "relative", width, height }}>
        {!!chartWidth && availabilityOverlay}
      </div>
    );
  }
  const padding = {
    top: 10,
    bottom: BOTTOM_PADDING + 15,
    left: 10,
    right: rightPad,
  };
  const plotRight = chartWidth - padding.right;
  const plotBottom = height - padding.bottom;
  const [xMin, xMax] = xDomain as [number, number];
  const [yA, yB] = yDomain as [number, number];
  const x = scaleLinear().domain([xMin, xMax]).range([padding.left, plotRight]);
  const y = scaleLinear().domain([yA, yB]).range([plotBottom, padding.top]);
  const [yMin, yMax] = yA <= yB ? [yA, yB] : [yB, yA];

  const palette = getPalette(question.status);
  const lineStroke = color(palette.line[0], palette.line[1]);
  const rangeFill = color(palette.range[0], palette.range[1]);
  const chipFill = color(palette.chip[0], palette.chip[1]);

  // Everything outside the plot is clipped anyway. Keeping paths near the
  // canvas matters: resvg can drop a translucent fill whose path runs
  // hundreds of pixels off it.
  const px = (value: number) =>
    Math.max(-CLAMP_MARGIN, Math.min(chartWidth + CLAMP_MARGIN, x(value)));
  const py = (value: number) =>
    Math.max(-CLAMP_MARGIN, Math.min(height + CLAMP_MARGIN, y(value)));
  const linePath =
    line<LinePoint>()
      .defined((d) => !isNil(d.y))
      .x((d) => px(d.x))
      .y((d) => py(d.y as number))
      .curve(curveStepAfter)(cropSteps(cpLine, xMin)) ?? "";
  const areaPath =
    area<Area[number]>()
      .defined((d) => !isNil(d.y) && !isNil(d.y0))
      .x((d) => px(d.x))
      .y1((d) => py(d.y as number))
      .y0((d) => py(d.y0 as number))
      .curve(curveStepAfter)(cropSteps(cpArea, xMin)) ?? "";

  const yAxisLabel = yLabel ? `(${yLabel})` : undefined;
  const yTickX =
    plotRight +
    (rightPad - (yAxisLabel ? Y_AXIS_LABEL_RESERVED_PX : 0) - 4) +
    TICK_SIZE;
  const xAxisY = height - X_AXIS_OFFSET;
  const showXTickLabels = !hideCP;

  // Victory drops tick values outside the domain before formatting, so the
  // label index (which thins labels) counts from the first visible tick.
  const xTicks = xScale.ticks
    .filter((tick) => tick >= xMin && tick <= xMax)
    .map((tick, index) => {
      const text = xScale.tickFormat(tick, index);
      const px = x(tick);
      const estimatedWidth = (text.length * TICK_FONT_SIZE) / 2;
      const anchor: "start" | "middle" | "end" =
        px - estimatedWidth < 0
          ? "start"
          : px > chartWidth - estimatedWidth
            ? "end"
            : "middle";
      return { text, px, anchor };
    })
    .filter((tick) => !!tick.text);

  const resolutionText =
    isNil(question.resolution) || isUnsuccessfullyResolved(question.resolution)
      ? null
      : formatResolution({
          resolution: question.resolution,
          questionType: question.type,
          locale: ctx.locale,
          scaling: question.scaling,
          actual_resolve_time: resolveTime,
        });

  const lastPoint = cpLine.at(-1);
  const valueChip =
    !hideCP && lastPoint && !isNil(lastPoint.y) && !isContinuous
      ? getValueChip({
          point: lastPoint,
          isCursorActive: lastPoint.x !== xDomain.at(-1),
          resolutionText,
          px: x(lastPoint.x),
          py: y(lastPoint.y),
          chartWidth,
          rightPad,
          question,
        })
      : null;

  const resolutionMarker = getResolutionMarker(resolutionPoint, yMin, yMax);
  // Only an out-of-range marker reaches past the chart edge.
  const svgProps =
    resolutionMarker && resolutionMarker.placement !== "in"
      ? overflowSvgProps({ viewWidth: chartWidth, viewHeight: height })
      : {
          width: chartWidth,
          height,
          viewBox: `0 0 ${chartWidth} ${height}`,
          style: { position: "absolute" as const, left: 0, top: 0 },
        };

  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        width,
        height: boxHeight,
      }}
    >
      {/* Victory draws at the rounded container width; the sub-pixel
          difference from `width` isn't worth a nested transform, which
          satori composes slightly off. */}
      <svg {...svgProps}>
        <defs>
          <clipPath id="plot">
            <rect
              x={padding.left}
              y={padding.top}
              width={plotRight - padding.left}
              height={plotBottom - padding.top}
            />
          </clipPath>
        </defs>
        {yScale.ticks.map((tick) => (
          <line
            key={tick}
            x1={plotRight}
            x2={padding.left}
            y1={y(tick)}
            y2={y(tick)}
            stroke={color("gray", 400)}
            strokeWidth={1}
            strokeDasharray={CHART_DASH.grid.replace(" ", ", ")}
          />
        ))}
        {!hideCP && (
          <g clipPath="url(#plot)">
            <path
              d={areaPath}
              fill={rangeFill}
              stroke={rangeFill}
              opacity={0.3}
            />
            <path
              d={linePath}
              fill="none"
              stroke={lineStroke}
              strokeWidth={2.5}
              opacity={0.2}
            />
            <path
              d={linePath}
              fill="none"
              stroke={lineStroke}
              strokeWidth={1.5}
            />
          </g>
        )}
        {resolutionMarker?.placement === "in" && (
          <path
            d={diamondPath(x(resolutionMarker.x), y(resolutionMarker.y), 5)}
            fill={color("gray", 0)}
            stroke={color("purple", 800)}
            strokeWidth={2.5}
          />
        )}
        {resolutionMarker && resolutionMarker.placement !== "in" && (
          <OutOfRangeDiamond
            x={x(resolutionMarker.x)}
            y={y(resolutionMarker.y)}
            placement={resolutionMarker.placement}
            ctx={ctx}
          />
        )}
        {valueChip && (
          <rect
            x={valueChip.rectX}
            y={valueChip.rectY}
            width={valueChip.rectWidth}
            height={CHIP_HEIGHT}
            fill={chipFill}
            rx={2}
            ry={2}
          />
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
        {yScale.ticks.map((tick, index) => (
          <SvgText
            key={tick}
            x={yTickX}
            y={y(tick) + Y_LABEL_BASELINE_OFFSET}
            fontSize={TICK_FONT_SIZE}
            anchor="end"
            style={{ ...chartFont(TICK_FONT_SIZE), color: color("gray", 700) }}
          >
            {yScale.tickFormat(tick, index)}
          </SvgText>
        ))}
        {showXTickLabels &&
          xTicks.map((tick) => (
            <SvgText
              key={tick.px}
              x={tick.px}
              y={xAxisY + TICK_SIZE + X_LABEL_BASELINE_OFFSET}
              fontSize={TICK_FONT_SIZE}
              anchor={tick.anchor}
              style={{
                ...chartFont(TICK_FONT_SIZE),
                color: ctx.theme === "dark" ? "white" : "black",
              }}
            >
              {tick.text}
            </SvgText>
          ))}
        {yAxisLabel && (
          <UnitAxisLabel
            x={chartWidth - Y_AXIS_LABEL_ANCHOR_OFFSET}
            y={(padding.top + plotBottom) / 2}
            text={yAxisLabel}
            color={color("gray", 500)}
          />
        )}
        {valueChip?.resolvedLabel && (
          <SvgText
            x={valueChip.resolvedLabel.x}
            y={valueChip.resolvedLabel.y}
            fontSize={RESOLVED_LABEL_FONT_SIZE}
            anchor="middle"
            style={{
              ...chartFont(RESOLVED_LABEL_FONT_SIZE),
              ...fauxBold(RESOLVED_LABEL_FONT_SIZE, color("purple", 800)),
              color: color("purple", 800),
              letterSpacing: `${0.02 * RESOLVED_LABEL_FONT_SIZE}px`,
              textTransform: "uppercase",
            }}
          >
            RESOLVED
          </SvgText>
        )}
        {valueChip && (
          <SvgText
            x={valueChip.textX}
            y={valueChip.textY}
            fontSize={CHIP_FONT_SIZE}
            anchor="middle"
            style={{
              ...chartFont(CHIP_FONT_SIZE),
              ...fauxBold(CHIP_FONT_SIZE, color("gray", 0)),
              color: color("gray", 0),
              letterSpacing: `${CHIP_LETTER_SPACING_EM * CHIP_FONT_SIZE}px`,
            }}
          >
            {valueChip.text}
          </SvgText>
        )}
      </div>
      {availabilityOverlay}
    </div>
  );
}

/** Drops step points that end before `xMin`, keeping the one in effect. */
function cropSteps<T extends { x: number }>(points: T[], xMin: number): T[] {
  let start = 0;
  points.forEach((point, index) => {
    if (point.x <= xMin) start = index;
  });
  return points.slice(start);
}

function getPalette(status: QuestionStatus | undefined) {
  switch (status) {
    case QuestionStatus.RESOLVED:
      return {
        line: ["purple", 700],
        range: ["purple", 500],
        chip: ["purple", 800],
      } as const;
    case QuestionStatus.CLOSED:
      return {
        line: ["gray", 700],
        range: ["gray", 500],
        chip: ["gray", 700],
      } as const;
    default:
      return {
        line: ["olive", 700],
        range: ["olive", 500],
        chip: ["olive", 700],
      } as const;
  }
}

function getTimelineResolutionPoint(
  question: QuestionWithNumericForecasts,
  actualCloseTime: number | undefined
): LinePoint | null {
  const { resolution, actual_resolve_time: resolveTime } = question;
  if (isNil(resolution) || isNil(resolveTime) || isNil(actualCloseTime)) {
    return null;
  }
  const n = Number(resolveTime);
  let resolveSec: number | null;
  if (Number.isFinite(n) && String(resolveTime).trim() !== "") {
    resolveSec = Math.floor(n > 1e12 ? n / 1000 : n);
  } else {
    const ms = new Date(String(resolveTime)).getTime();
    resolveSec = Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
  }
  if (resolveSec == null) return null;

  return getResolutionPoint({
    lastAggregation:
      question.aggregations[question.default_aggregation_method].latest,
    questionType: question.type,
    resolution,
    resolveTime: Math.min(resolveSec, Math.floor(actualCloseTime / 1000)),
    scaling: question.scaling,
    inboundOutcomeCount: question.inbound_outcome_count,
    size: 5,
  });
}

function getResolutionMarker(
  point: LinePoint | null,
  yMin: number,
  yMax: number
) {
  if (!point || isNil(point.x) || isNil(point.y) || !Number.isFinite(point.y))
    return null;
  const placement: "in" | "below" | "above" =
    point.y < yMin ? "below" : point.y > yMax ? "above" : "in";
  return {
    x: point.x,
    y: Math.max(yMin, Math.min(yMax, point.y)),
    placement,
  };
}

// Victory's "diamond" scatter symbol.
function diamondPath(cx: number, cy: number, size: number) {
  const length = Math.sqrt(2 * (0.87 * size) ** 2);
  return `M ${cx}, ${cy + length} l ${length}, -${length} l -${length}, -${length} l -${length}, ${length} l ${length}, ${length} z`;
}

function OutOfRangeDiamond({
  x,
  y,
  placement,
  ctx,
}: {
  x: number;
  y: number;
  placement: "below" | "above";
  ctx: OgContext;
}) {
  const anchorY = placement === "above" ? y - 5 : y + 5;
  const rotate = placement === "above" ? 180 : 0;
  const dark = ctx.color("purple", 800);
  const light = ctx.color("purple", 500);
  return (
    <g transform={`translate(${x}, ${anchorY}) rotate(${rotate})`}>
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

function getValueChip({
  point,
  isCursorActive,
  resolutionText,
  px,
  py,
  chartWidth,
  rightPad,
  question,
}: {
  point: LinePoint;
  isCursorActive: boolean;
  resolutionText: string | null;
  px: number;
  py: number;
  chartWidth: number;
  rightPad: number;
  question: QuestionWithNumericForecasts;
}) {
  const hasResolution = !!resolutionText && !isCursorActive;
  const text = hasResolution
    ? String(resolutionText)
    : getPredictionDisplayValue(point.y as number, {
        questionType: question.type,
        scaling: question.scaling,
        actual_resolve_time: question.actual_resolve_time ?? null,
      }).split("\n")[0] ?? "";
  const rectWidth =
    fallbackBoldTextWidth(text, CHIP_FONT_SIZE, CHIP_LETTER_SPACING_EM) +
    CHIP_TEXT_PADDING;
  const chipOffset = !isNil(resolutionText) ? 8 : 0;
  const cx = isCursorActive
    ? px
    : Math.min(
        chartWidth - rightPad + rectWidth / 2 + chipOffset,
        chartWidth - rectWidth / 2 - 2
      );
  return {
    text,
    rectX: cx - rectWidth / 2,
    rectY: py - CHIP_HEIGHT / 2,
    rectWidth,
    textX: cx,
    textY: py + CHIP_FONT_SIZE * 0.35,
    resolvedLabel:
      hasResolution && question.type !== QuestionType.Binary
        ? { x: cx, y: py - CHIP_HEIGHT - 1 }
        : null,
  };
}
