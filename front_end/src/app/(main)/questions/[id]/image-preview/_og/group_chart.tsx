import { curveStepAfter, line, scaleLinear } from "d3";
import { isNil } from "lodash";
import type { ReactNode } from "react";

import { CHART_DASH } from "@/constants/chart_dash";
import { CHART_STROKE_WIDTH } from "@/constants/chart_stroke";
import { METAC_COLORS } from "@/constants/colors";
import { getEffectiveVisibleCount } from "@/constants/questions";
import {
  DEFAULT_TIMELINE_Y_DOMAIN_OPTIONS,
  LinePoint,
  TimelineChartZoomOption,
} from "@/types/charts";
import { GroupOfQuestionsPost, PostStatus } from "@/types/post";
import {
  ForecastAvailability,
  QuestionType,
  QuestionWithNumericForecasts,
} from "@/types/question";
import {
  getAxisRightPadding,
  Y_AXIS_LABEL_ANCHOR_OFFSET,
  Y_AXIS_LABEL_RESERVED_PX,
} from "@/utils/charts/axis";
import { buildGroupChartData } from "@/utils/charts/group";
import { getGroupQuestionsTimestamps } from "@/utils/charts/timestamps";
import { chartFont, interFont } from "@/utils/og/fonts.server";
import { SvgText } from "@/utils/og/svg_text";
import { themeColor } from "@/utils/og/theme";
import { generateChoiceItemsFromGroupQuestions } from "@/utils/questions/choices";
import { getGroupForecastAvailability } from "@/utils/questions/forecastAvailability";
import {
  getContinuousGroupScaling,
  getPostDrivenTime,
} from "@/utils/questions/helpers";
import { getCommonUnit } from "@/utils/questions/units";

import { OgAvailabilityOverlay } from "./availability_overlay";
import { UnitAxisLabel } from "./axis_label";
import { OgContext } from "./context";
import { MC_TILE_GAP, OgMultipleChoiceLegend } from "./multiple_choice";
import { overflowSvgProps } from "./overflow_svg";

// DetailedGroupCard → MultipleChoiceTile → GroupChart, for binary and
// continuous groups drawn as a multiple-choice graph in a wide embed.
const TICK_FONT_SIZE = 10;
const PLOT_TOP = 10;
const EMBED_BOTTOM_PADDING = 20 - 6;
const TICK_SIZE = 5;
const Y_LABEL_BASELINE_OFFSET = 3.55;
// VictoryAxis tickLabels padding 5 on top of the "start" anchor offset.
const X_LABEL_BASELINE_OFFSET = 15.55;
const EMBED_X_LABEL_DX = 16;
const POINT_SIZE = 9;
// GroupChart's domainPadding
const Y_DOMAIN_PADDING = 3;

export function buildGroupPlot({
  post,
  width,
  chartHeight,
  ctx,
}: {
  post: GroupOfQuestionsPost<QuestionWithNumericForecasts>;
  width: number;
  chartHeight: number;
  ctx: OgContext;
}): ReactNode {
  const group = post.group_of_questions;
  const { questions } = group;
  const groupType = questions[0]?.type;
  const isContinuousGroup =
    groupType === QuestionType.Numeric ||
    groupType === QuestionType.Discrete ||
    groupType === QuestionType.Date;
  const availability = getGroupForecastAvailability(questions);
  if (
    availability.isEmpty &&
    availability.cpRevealsOn &&
    post.status !== PostStatus.OPEN
  ) {
    return null;
  }

  const maxVisible = getEffectiveVisibleCount(questions.length);
  const choices = generateChoiceItemsFromGroupQuestions(group, {
    activeCount: maxVisible,
  });
  const timestamps = getGroupQuestionsTimestamps(questions, {
    withUserTimestamps: !!availability.cpRevealsOn,
  });
  const scaling = isContinuousGroup
    ? getContinuousGroupScaling(questions)
    : undefined;
  const yLabel = isContinuousGroup
    ? getCommonUnit(
        questions.map((q) => ({
          unit: q.unit,
          scaling: q.scaling ? { unit: q.unit } : null,
        }))
      ) ?? undefined
    : undefined;
  const columnWidth = (width - MC_TILE_GAP) / 2;

  return (
    <div
      style={{ display: "flex", alignItems: "flex-start", gap: MC_TILE_GAP }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: columnWidth,
          minWidth: 0,
        }}
      >
        <OgMultipleChoiceLegend
          choices={choices}
          visibleChoicesCount={Math.min(maxVisible, choices.length)}
          questionType={groupType}
          ctx={ctx}
        />
      </div>
      <div style={{ display: "flex", width: columnWidth }}>
        <OgGroupChart
          choices={choices}
          timestamps={timestamps}
          questionType={groupType ?? QuestionType.Binary}
          scaling={scaling}
          yLabel={yLabel}
          actualCloseTime={getPostDrivenTime(
            post.actual_close_time ?? post.scheduled_close_time
          )}
          openTime={getPostDrivenTime(post.open_time)}
          availability={availability}
          width={columnWidth}
          height={chartHeight}
          ctx={ctx}
        />
      </div>
    </div>
  );
}

function OgGroupChart({
  choices,
  timestamps,
  questionType,
  scaling,
  yLabel,
  actualCloseTime,
  openTime,
  availability,
  width,
  height,
  ctx,
}: {
  choices: Parameters<typeof buildGroupChartData>[0]["choiceItems"];
  timestamps: number[];
  questionType: QuestionType;
  scaling: ReturnType<typeof getContinuousGroupScaling> | undefined;
  yLabel?: string;
  actualCloseTime?: number;
  openTime?: number;
  availability: ForecastAvailability;
  width: number;
  height: number;
  ctx: OgContext;
}) {
  const { color, theme } = ctx;
  const chartWidth = Math.round(width);
  const { xScale, yScale, graphs, xDomain, yDomain } = buildGroupChartData({
    timestamps,
    choiceItems: choices,
    width: chartWidth,
    height,
    zoom: TimelineChartZoomOption.All,
    questionType,
    scaling,
    actualCloseTime,
    extraTheme: {},
    hideCP: false,
    openTime,
    yDomainOptions: { source: DEFAULT_TIMELINE_Y_DOMAIN_OPTIONS.source },
    binaryYZoom: false,
  });

  const { rightPadding, MIN_RIGHT_PADDING } = getAxisRightPadding(
    yScale,
    TICK_FONT_SIZE,
    yLabel
  );
  const rightPad = Math.max(rightPadding, MIN_RIGHT_PADDING);
  const plotRight = chartWidth - rightPad;
  const plotBottom = height - EMBED_BOTTOM_PADDING;
  const [xMin, xMax] = xDomain as [number, number];
  const [yA, yB] = yDomain as [number, number];
  const x = scaleLinear().domain([xMin, xMax]).range([0, plotRight]);
  const y = scaleLinear()
    .domain([yA, yB])
    .range([plotBottom - Y_DOMAIN_PADDING, PLOT_TOP + Y_DOMAIN_PADDING]);
  const px = (value: number) =>
    Math.max(-20, Math.min(chartWidth + 20, x(value)));
  const py = (value: number) => Math.max(-20, Math.min(height + 20, y(value)));
  const linePath = (points: LinePoint[]) =>
    line<LinePoint>()
      .defined((p) => !isNil(p.y))
      .x((p) => px(p.x))
      .y((p) => py(p.y as number))
      .curve(curveStepAfter)(cropSteps(points, xMin)) ?? "";

  const yAxisLabel = yLabel;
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

  const active = graphs.filter((g) => g.active);
  const activePaths = active.map((g) => ({ g, d: linePath(g.line) }));
  // Drawn last and unclipped, like the site's VictoryPortal.
  const outOfRange = active.flatMap((g) => {
    const point = g.resolutionPoint;
    return point && !isNil(point.x) && isOutOfRange(point)
      ? [{ g, point: { ...point, x: point.x } }]
      : [];
  });

  return (
    <div style={{ display: "flex", position: "relative", width, height }}>
      <svg
        width={chartWidth}
        height={height}
        viewBox={`0 0 ${chartWidth} ${height}`}
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <defs>
          <clipPath id="group-plot">
            <rect
              x={0}
              y={PLOT_TOP}
              width={plotRight}
              height={plotBottom - PLOT_TOP}
            />
          </clipPath>
        </defs>
        {yScale.ticks.map((tick) => (
          <line
            key={tick}
            x1={plotRight}
            x2={0}
            y1={y(tick)}
            y2={y(tick)}
            stroke={color("gray", 400)}
            strokeWidth={CHART_STROKE_WIDTH.grid}
            strokeDasharray={CHART_DASH.grid.replace(" ", ", ")}
          />
        ))}
        <g clipPath="url(#group-plot)">
          {activePaths.map(({ g, d }) => (
            <path
              key={`bg-${g.choice}`}
              d={d}
              fill="none"
              stroke={themeColor(g.color, theme)}
              strokeOpacity={0.2}
              strokeWidth={CHART_STROKE_WIDTH.forecastLine}
            />
          ))}
          {activePaths.map(({ g, d }) => (
            <path
              key={`main-${g.choice}`}
              d={d}
              fill="none"
              stroke={themeColor(g.color, theme)}
              strokeWidth={CHART_STROKE_WIDTH.forecastLine}
            />
          ))}
        </g>
        {active.map((g) => {
          // Victory's cursor point, which rests on the line's last value.
          const last = g.line.at(-1);
          if (!last || isNil(last.y)) return null;
          return (
            <circle
              key={`end-${g.choice}`}
              cx={x(last.x)}
              cy={y(last.y)}
              r={3}
              fill={themeColor(g.color, theme)}
              stroke={themeColor(g.color, theme)}
              strokeWidth={CHART_STROKE_WIDTH.predictionRange}
            />
          );
        })}
        {active.map((g) => {
          const point = g.resolutionPoint;
          if (!point || isNil(point.x) || isOutOfRange(point)) return null;
          const stroke = themeColor(g.color, theme);
          return (
            <ResolutionPointMarks
              key={`res-${g.choice}`}
              point={point}
              x={x}
              y={y}
              stroke={stroke}
              atRightEdge={x(point.x) === chartWidth - rightPad}
              ctx={ctx}
            />
          );
        })}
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
            x={
              plotRight +
              (rightPad - (yAxisLabel ? Y_AXIS_LABEL_RESERVED_PX : 0) - 4) +
              TICK_SIZE
            }
            y={y(tick) + Y_LABEL_BASELINE_OFFSET}
            fontSize={TICK_FONT_SIZE}
            anchor="end"
            style={{ ...chartFont(TICK_FONT_SIZE), color: color("gray", 700) }}
          >
            {yScale.tickFormat(tick, index)}
          </SvgText>
        ))}
        {xTicks.map((tick) => (
          <SvgText
            key={tick.tx}
            x={tick.tx}
            y={plotBottom + X_LABEL_BASELINE_OFFSET}
            fontSize={TICK_FONT_SIZE}
            anchor={tick.anchor}
            style={{ ...chartFont(TICK_FONT_SIZE), color: color("gray", 700) }}
          >
            {tick.text}
          </SvgText>
        ))}
        {yAxisLabel && (
          <UnitAxisLabel
            x={chartWidth - Y_AXIS_LABEL_ANCHOR_OFFSET}
            y={(PLOT_TOP + plotBottom) / 2}
            text={yAxisLabel}
            color={color("gray", 500)}
          />
        )}
        {active.map((g) => {
          const point = g.resolutionPoint;
          if (
            !point ||
            isNil(point.x) ||
            !point.text ||
            point.placement === "below" ||
            point.placement === "above"
          ) {
            return null;
          }
          const textColor =
            g.color === METAC_COLORS["mc-option"][1]
              ? themeColor(METAC_COLORS["mc-option-text"][1], theme)
              : themeColor(g.color, theme);
          const sx = x(point.x);
          const sy = y(point.y);
          const shift = sx === chartWidth - rightPad ? POINT_SIZE / 2 : 0;
          const adjust = point.y > 0.5 ? POINT_SIZE / 4 : -POINT_SIZE / 4;
          return (
            <SvgText
              key={`res-text-${g.choice}`}
              x={sx - POINT_SIZE * (point.text === "Yes" ? 1.4 : 0.9) - shift}
              y={sy + POINT_SIZE / 2 + adjust}
              fontSize={POINT_SIZE * 1.3}
              style={{
                ...interFont(POINT_SIZE * 1.3, 500),
                color: textColor,
              }}
            >
              {point.text}
            </SvgText>
          );
        })}
      </div>
      {outOfRange.length > 0 && (
        <svg
          {...overflowSvgProps({ viewWidth: chartWidth, viewHeight: height })}
        >
          {outOfRange.map(({ g, point }) => (
            <OutOfRangeMarker
              key={`res-${g.choice}`}
              x={x(point.x)}
              y={y(point.placement === "below" ? 0 : 1)}
              from={
                !isNil(point.x1) && !isNil(point.y1)
                  ? { x: x(point.x1), y: y(point.y1) }
                  : null
              }
              placement={point.placement}
              color={themeColor(g.color, theme)}
              ctx={ctx}
            />
          ))}
        </svg>
      )}
      <OgAvailabilityOverlay
        availability={availability}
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

// GroupResolutionPoint: a labelled box ("Yes"/"No") or a rotated square.
function ResolutionPointMarks({
  point,
  x,
  y,
  stroke,
  atRightEdge,
  ctx,
}: {
  point: { x?: number; y: number; text?: string; x1?: number; y1?: number };
  x: (value: number) => number;
  y: (value: number) => number;
  stroke: string;
  atRightEdge: boolean;
  ctx: OgContext;
}) {
  const sx = x(point.x as number);
  const sy = y(point.y);
  const text = point.text;
  const textOffset =
    point.y === 0.5 ? 0 : point.y > 0.5 ? -POINT_SIZE : POINT_SIZE;
  const adjust = point.y > 0.5 ? POINT_SIZE / 4 : -POINT_SIZE / 4;
  const shift = atRightEdge ? POINT_SIZE / 2 : 0;
  return (
    <g>
      {!isNil(point.x1) &&
        !isNil(point.y1) &&
        point.x1 !== 0 &&
        point.y1 !== 0 &&
        Math.abs(point.y1 - point.y) > 0.1 && (
          <line
            x1={x(point.x1)}
            y1={y(point.y1)}
            x2={sx}
            y2={sy - (text ? textOffset : 0)}
            stroke={stroke}
            strokeWidth={1}
            strokeDasharray={CHART_DASH.threshold.replace(" ", ", ")}
          />
        )}
      {text ? (
        <rect
          x={sx - POINT_SIZE * (text === "Yes" ? 1.4 : 0.9) - 2 - shift}
          y={sy - (POINT_SIZE * 1.5) / 2 + adjust}
          width={POINT_SIZE * (text === "Yes" ? 2.5 : 2) + 2}
          height={POINT_SIZE * 1.5}
          fill={ctx.color("gray", 0)}
          stroke={stroke}
          strokeWidth={1}
          rx={2}
          ry={2}
        />
      ) : (
        <rect
          transform={`rotate(45, ${sx}, ${sy})`}
          width={POINT_SIZE}
          height={POINT_SIZE}
          x={sx - POINT_SIZE / 2}
          y={sy - POINT_SIZE / 2}
          fill={ctx.color("gray", 200)}
          stroke={stroke}
          strokeWidth={2}
        />
      )}
    </g>
  );
}

// ResolutionDiamond for resolutions outside the y range.
function OutOfRangeMarker({
  x,
  y,
  from,
  placement,
  color,
  ctx,
}: {
  x: number;
  y: number;
  from: { x: number; y: number } | null;
  placement: "below" | "above";
  color: string;
  ctx: OgContext;
}) {
  const anchorY = placement === "above" ? y - 5 : y + 5;
  const rotate = placement === "above" ? 180 : 0;
  const light = ctx.color("gray", 400);
  return (
    <g>
      {from && Math.abs(from.y - y) > 0.1 && (
        <line
          x1={from.x}
          y1={from.y}
          x2={x}
          y2={y}
          stroke={color}
          strokeWidth={CHART_STROKE_WIDTH.grid}
          strokeDasharray={CHART_DASH.threshold.replace(" ", ", ")}
        />
      )}
      <g transform={`translate(${x}, ${anchorY}) rotate(${rotate})`}>
        <g transform="translate(-7,-12)">
          <path
            d="M12.2324 7L7 12.2324L1.76758 7L7 1.76758L12.2324 7Z"
            strokeWidth={2.5}
            stroke={color}
            fill={ctx.color("gray", 0)}
          />
          <path
            d="M6.53516 18.7148L1.28516 13.4648C1.01172 13.2188 1.01172 12.8086 1.28516 12.5352C1.53125 12.2891 1.94141 12.2891 2.21484 12.5352L7 17.3477L11.7852 12.5625C12.0312 12.2891 12.4414 12.2891 12.7148 12.5625C12.9609 12.8086 12.9609 13.2188 12.7148 13.4648L7.4375 18.7148C7.19141 18.9883 6.78125 18.9883 6.53516 18.7148Z"
            fill={color}
          />
          <path
            d="M6.53516 23.7148L1.28516 18.4648C1.01172 18.2188 1.01172 17.8086 1.28516 17.5352C1.53125 17.2891 1.94141 17.2891 2.21484 17.5352L7 22.3477L11.7852 17.5625C12.0312 17.2891 12.4414 17.2891 12.7148 17.5625C12.9609 17.8086 12.9609 18.2188 12.7148 18.4648L7.4375 23.7148C7.19141 23.9883 6.78125 23.9883 6.53516 23.7148Z"
            fill={light}
          />
        </g>
      </g>
    </g>
  );
}

function cropSteps<T extends { x: number }>(points: T[], xMin: number): T[] {
  let start = 0;
  points.forEach((point, index) => {
    if (point.x <= xMin) start = index;
  });
  return points.slice(start);
}

function isOutOfRange<T extends { placement?: string }>(
  point: T
): point is T & { placement: "below" | "above" } {
  return point.placement === "below" || point.placement === "above";
}
