import { area, curveLinear, curveStep, line, scaleLinear } from "d3";
import { isNil } from "lodash";
import type { CSSProperties, ReactNode } from "react";

import { LinePoint } from "@/types/charts";
import { QuestionStatus } from "@/types/post";
import { QuestionType, QuestionWithNumericForecasts } from "@/types/question";
import {
  ContinuousAreaColor,
  generateNumericAreaGraph,
  getContinuousAreaChartData,
} from "@/utils/charts/minified_area";
import { getResolutionPoint } from "@/utils/charts/resolution";
import {
  getDiscreteValueOptions,
  getPredictionDisplayValue,
} from "@/utils/formatters/prediction";
import { formatResolution } from "@/utils/formatters/resolution";
import { interText } from "@/utils/og/fonts.server";
import { getQuestionForecastAvailability } from "@/utils/questions/forecastAvailability";
import { isSuccessfullyResolved } from "@/utils/questions/resolution";

import { OgContext } from "./context";
import { OgCPMovementMessage } from "./header";

// QuestionHeaderCPStatus for continuous questions in a wide embed: an
// outlined box with the CP (or resolution) over a minified distribution.
const BOX_MIN_WIDTH = 110;
const BOX_MAX_WIDTH = 195;
const BOX_PADDING = 12;
// border-[0.5px] renders 1px wide
const BOX_BORDER = 1;
const MINI_CHART_HEIGHT = 90;

type BoxKind = "cp" | "resolution" | "empty";

export function getCPBoxKind(
  question: QuestionWithNumericForecasts
): BoxKind | null {
  if (question.status === QuestionStatus.RESOLVED && question.resolution) {
    return "resolution";
  }
  const availability = getQuestionForecastAvailability(question);
  if (availability.isEmpty && !availability.cpRevealsOn) return "empty";
  if (availability.cpRevealsOn) return null;
  return "cp";
}

/** The parts of the box that decide its width. */
export function OgCPBoxSizer({
  question,
  ctx,
}: {
  question: QuestionWithNumericForecasts;
  ctx: OgContext;
}) {
  return (
    <div style={cpBoxStyle(question, ctx)}>
      <OgCPBoxText question={question} ctx={ctx} />
      {getCPBoxKind(question) === "cp" && (
        <OgCPMovementMessage question={question} ctx={ctx} />
      )}
    </div>
  );
}

function OgCPBoxText({
  question,
  ctx,
}: {
  question: QuestionWithNumericForecasts;
  ctx: OgContext;
}) {
  const kind = getCPBoxKind(question);
  const { color, t } = ctx;
  if (kind === "empty") {
    return (
      <div
        style={{
          ...interText(14, 400, 20),
          color: color("gray", 500),
          textAlign: "center",
        }}
      >
        {t("currentEstimate")}
      </div>
    );
  }
  if (kind === "resolution") {
    const successful = isSuccessfullyResolved(question.resolution);
    const truncate: CSSProperties = {
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
    };
    return (
      <div style={{ display: "flex", flexDirection: "column" }}>
        {successful && (
          <div
            style={{
              ...interText(10, 400, 14),
              color: color("gray", 700),
              textAlign: "center",
            }}
          >
            {t("resolved")}
          </div>
        )}
        <div
          style={{
            ...interText(14, 700, 20),
            color: successful ? color("purple", 800) : color("gray", 700),
            textAlign: "center",
            ...truncate,
          }}
        >
          {formatResolution({
            resolution: question.resolution,
            questionType: question.type,
            scaling: question.scaling,
            locale: ctx.locale,
            unit: question.unit,
            actual_resolve_time: question.actual_resolve_time ?? null,
            completeBounds: true,
            longBounds: true,
          })}
        </div>
      </div>
    );
  }
  return <OgContinuousCPBar question={question} ctx={ctx} />;
}

function OgContinuousCPBar({
  question,
  ctx,
}: {
  question: QuestionWithNumericForecasts;
  ctx: OgContext;
}) {
  const { color } = ctx;
  const latest =
    question.aggregations[question.default_aggregation_method]?.latest;
  if (!latest) return null;

  const lower = latest.interval_lower_bounds?.[0];
  const upper = latest.interval_upper_bounds?.[0];
  const [centerLabel, intervalLabel] = getPredictionDisplayValue(
    latest.centers?.[0],
    {
      questionType: question.type,
      scaling: question.scaling,
      range: !isNil(lower) && !isNil(upper) ? [lower, upper] : [],
      unit: question.unit,
      actual_resolve_time: question.actual_resolve_time ?? null,
      discreteValueOptions: getDiscreteValueOptions(question),
    },
    false
  )
    .split("\n")
    // Browsers size and center these lines including trailing spaces, which
    // satori trims; non-breaking ones survive.
    .map((label) =>
      label.replace(/ +$/, (spaces) => "\u00a0".repeat(spaces.length))
    );

  const isClosed = question.status === QuestionStatus.CLOSED;
  const isResolved = question.status === QuestionStatus.RESOLVED;
  const isDate = question.type === QuestionType.Date;
  const textColor = isResolved
    ? color("purple", 800)
    : isClosed
      ? color("gray", 800)
      : color("olive", 900);
  const centerColor = isResolved
    ? color("purple", 800)
    : isClosed
      ? color("gray", 800)
      : color("olive", 800);
  const truncate: CSSProperties = {
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 2,
        paddingTop: 4,
        color: textColor,
        textAlign: "center",
      }}
    >
      <div
        style={{
          ...interText(14, 700, 20, { tabularNums: true }),
          color: centerColor,
          ...truncate,
        }}
      >
        {centerLabel}
      </div>
      {!isNil(intervalLabel) && (
        <div
          style={
            isDate
              ? { ...interText(12, 400, 16, { tabularNums: true }) }
              : {
                  ...interText(14, 400, 20, { tabularNums: true }),
                  ...truncate,
                }
          }
        >
          {intervalLabel}
        </div>
      )}
    </div>
  );
}

function cpBoxStyle(
  question: QuestionWithNumericForecasts,
  ctx: OgContext
): CSSProperties {
  const kind = getCPBoxKind(question);
  const { color } = ctx;
  const borderColor =
    kind === "resolution"
      ? isSuccessfullyResolved(question.resolution)
        ? color("purple", 500)
        : color("gray", 300)
      : question.status === QuestionStatus.RESOLVED
        ? color("purple", 500)
        : question.status === QuestionStatus.CLOSED
          ? color("gray", 500)
          : color("olive", 500);
  return {
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box",
    minWidth: BOX_MIN_WIDTH,
    maxWidth: kind === "resolution" ? undefined : BOX_MAX_WIDTH,
    padding: BOX_PADDING,
    border: `${BOX_BORDER}px solid ${borderColor}`,
    borderRadius: kind === "resolution" ? 10 : 6,
    ...(kind === "empty"
      ? { alignItems: "center", justifyContent: "center" }
      : {}),
  };
}

export function OgContinuousCPBox({
  question,
  width,
  ctx,
}: {
  question: QuestionWithNumericForecasts;
  width: number;
  ctx: OgContext;
}): ReactNode {
  const kind = getCPBoxKind(question);
  if (!kind) return null;
  const innerWidth = width - 2 * (BOX_PADDING + BOX_BORDER);

  return (
    <div style={{ ...cpBoxStyle(question, ctx), width, flexShrink: 0 }}>
      <OgCPBoxText question={question} ctx={ctx} />
      {kind !== "empty" && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            marginTop: kind === "cp" ? 6 : 0,
          }}
        >
          <OgMiniAreaChart
            question={question}
            width={Math.round(innerWidth)}
            height={MINI_CHART_HEIGHT}
            ctx={ctx}
          />
        </div>
      )}
      {kind === "cp" && <OgCPMovementMessage question={question} ctx={ctx} />}
    </div>
  );
}

const HORIZONTAL_PADDING = 10;

const AREA_COLORS: Record<
  ContinuousAreaColor,
  { fill: string[]; line: string[]; median: string[]; dot: string[] }
> = {
  green: {
    fill: ["olive", "500"],
    line: ["olive", "700"],
    median: ["olive", "700"],
    dot: ["olive", "800"],
  },
  gray: {
    fill: ["gray", "500"],
    line: ["gray", "600"],
    median: ["gray", "500"],
    dot: ["gray", "600"],
  },
  purple: {
    fill: ["purple", "500"],
    line: ["purple", "700"],
    median: ["purple", "700"],
    dot: ["purple", "800"],
  },
  orange: {
    fill: ["orange", "400"],
    line: ["orange", "600"],
    median: ["olive", "700"],
    dot: ["olive", "800"],
  },
};

/** MinifiedContinuousAreaChart with hidden labels (embed CP box). */
function OgMiniAreaChart({
  question,
  width,
  height,
  ctx,
}: {
  question: QuestionWithNumericForecasts;
  width: number;
  height: number;
  ctx: OgContext;
}) {
  const c = (pair: string[]) =>
    ctx.color(pair[0] as "gray", pair[1] as unknown as 500);
  const data = getContinuousAreaChartData({
    question,
    isClosed: question.status === QuestionStatus.CLOSED,
    isResolved: question.status === QuestionStatus.RESOLVED,
  });
  const discrete = question.type === QuestionType.Discrete;
  const charts = data.map((datum) =>
    generateNumericAreaGraph({
      pmf: datum.pmf,
      cdf: datum.cdf,
      graphType: "pmf",
      type: datum.type,
      question,
    })
  );

  let xDomain: [number, number];
  let yDomain: [number, number];
  if (!discrete) {
    const maxValue = Math.max(
      ...data.map((x) => x.pmf.slice(1, x.pmf.length - 1)).flat()
    );
    xDomain = [0, 1];
    yDomain = [0, 1.2 * (maxValue <= 0 ? 1 : maxValue)];
  } else {
    xDomain = [
      Math.min(
        ...charts.map((chart) => 2 * (chart.graphLine.at(0)?.x ?? 0)),
        0
      ),
      Math.max(
        ...charts.map(
          (chart) => 1 + 2 * ((chart.graphLine.at(-1)?.x ?? 1) - 1)
        ),
        1
      ),
    ];
    const maxValue = Math.max(...data.map((x) => x.pmf).flat());
    yDomain = [0, Math.min(1, 1.2 * (maxValue <= 0 ? 1 : maxValue))];
  }

  const hasResolution =
    !isNil(question.resolution) && question.resolution !== "";
  const bottomPadding = hasResolution ? 8 : 3;
  const plotBottom = height - bottomPadding;
  const x = scaleLinear()
    .domain(xDomain)
    .range([HORIZONTAL_PADDING, width - HORIZONTAL_PADDING]);
  const y = scaleLinear().domain(yDomain).range([plotBottom, 0]);

  const openBoundCount =
    (question.open_lower_bound ? 1 : 0) + (question.open_upper_bound ? 1 : 0);
  const barWidth =
    (width - HORIZONTAL_PADDING) /
    (1.09 * ((question.inbound_outcome_count || 200) + openBoundCount));

  const resolutionPoint = hasResolution
    ? getResolutionPoint({
        questionType: question.type,
        resolution: question.resolution as NonNullable<
          typeof question.resolution
        >,
        resolveTime: 1,
        scaling: question.scaling,
        inboundOutcomeCount: question.inbound_outcome_count,
      })
    : null;

  const defined = (d: LinePoint) => !isNil(d.y);
  const linePath = (points: LinePoint[]) =>
    line<LinePoint>()
      .defined(defined)
      .x((d) => x(d.x))
      .y((d) => y(d.y as number))
      .curve(discrete ? curveStep : curveLinear)(points) ?? "";
  const areaPath = (points: LinePoint[]) =>
    area<LinePoint>()
      .defined(defined)
      .x((d) => x(d.x))
      .y0(y(yDomain[0]))
      .y1((d) => y(d.y as number))(points) ?? "";

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <defs>
        <clipPath id="mini-plot">
          <rect
            x={HORIZONTAL_PADDING}
            y={0}
            width={width - 2 * HORIZONTAL_PADDING}
            height={plotBottom}
          />
        </clipPath>
      </defs>
      {charts.map((chart, i) => {
        const colors = AREA_COLORS[chart.color];
        const fill = c(colors.fill);
        const opacity = chart.type === "user_previous" ? 0.1 : 0.3;
        if (discrete) {
          return (
            <g key={`bars-${i}`} opacity={opacity}>
              {chart.graphLine
                .filter((p) => !isNil(p.y))
                .map((p, j) => (
                  <rect
                    key={j}
                    x={x(p.x) - barWidth / 2}
                    y={y(p.y as number)}
                    width={barWidth}
                    height={y(yDomain[0]) - y(p.y as number)}
                    fill={fill}
                  />
                ))}
            </g>
          );
        }
        return (
          <g key={`area-${i}`} clipPath="url(#mini-plot)">
            <path
              d={areaPath(chart.graphLine)}
              fill={fill}
              stroke={fill}
              opacity={opacity}
            />
          </g>
        );
      })}
      {charts.map((chart, i) => (
        <g key={`edge-${i}`} clipPath="url(#mini-plot)">
          <path
            d={linePath(chart.graphLine)}
            fill="none"
            stroke={c(AREA_COLORS[chart.color].line)}
            strokeWidth={1}
          />
        </g>
      ))}
      {charts.map((chart, i) => {
        const median = chart.verticalLines[1];
        if (!median || chart.color === "orange" || isNil(median.y)) {
          return null;
        }
        const colors = AREA_COLORS[chart.color];
        return (
          <g key={`median-${i}`}>
            <g clipPath="url(#mini-plot)">
              <line
                x1={x(median.x)}
                x2={x(median.x)}
                y1={y(0)}
                y2={y(median.y)}
                stroke={c(colors.median)}
                strokeWidth={1}
              />
            </g>
            <circle
              cx={x(median.x)}
              cy={y(median.y)}
              r={3}
              fill={c(colors.dot)}
              stroke={c(colors.dot)}
              strokeWidth={1}
            />
          </g>
        );
      })}
      {/* Victory drops scatter points outside the x domain, like a
          resolution past an open bound. */}
      {resolutionPoint &&
        !isNil(resolutionPoint.y) &&
        resolutionPoint.y >= Math.min(...xDomain) &&
        resolutionPoint.y <= Math.max(...xDomain) && (
          <path
            d={diamond(x(resolutionPoint.y), y(yDomain[0]), 3.5)}
            fill={ctx.color("gray", 0)}
            stroke={ctx.color("purple", 800)}
            strokeWidth={2}
          />
        )}
    </svg>
  );
}

// Victory's "diamond" scatter symbol.
function diamond(cx: number, cy: number, size: number) {
  const length = Math.sqrt(2 * (0.87 * size) ** 2);
  return `M ${cx}, ${cy + length} l ${length}, -${length} l -${length}, -${length} l -${length}, ${length} l ${length}, ${length} z`;
}
