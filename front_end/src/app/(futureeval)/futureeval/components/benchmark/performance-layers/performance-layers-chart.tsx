"use client";

import { range as d3Range } from "d3-array";
import { useMemo } from "react";
import {
  VictoryAxis,
  VictoryChart,
  VictoryLabel,
  VictoryLine,
  VictoryScatter,
  VictoryVoronoiContainer,
} from "victory";
import type { CallbackArgs } from "victory-core";

import { darkTheme, lightTheme } from "@/constants/chart_theme";
import { METAC_COLORS } from "@/constants/colors";
import { useBreakpoint } from "@/hooks/tailwind";
import useAppTheme from "@/hooks/use_app_theme";
import useContainerSize from "@/hooks/use_container_size";

import {
  formatInterval,
  frontierPoints,
  type PerformanceLayers,
  type ScoredPoint,
} from "./layer-data";
import { generateTrendLineData } from "../performance-over-time/sota-trend";

export type LayerKey =
  | "models"
  | "agents"
  | "harnesses"
  | "topCustomBots"
  | "otherCustomBots"
  | "pros"
  | "individualPros"
  | "community"
  | "trend";

type Props = {
  layers: PerformanceLayers;
  visible: Record<LayerKey, boolean>;
  onHoverTextChange: (text: string | null) => void;
};

type HoverDatum = { x: number; y: number; hoverText: string };
type Padding = { top: number; bottom: number; left: number; right: number };

const LAYER_COLORS = {
  model: { DEFAULT: "#008C83", dark: "#23FBE3" },
  agent: { DEFAULT: "#00564F", dark: "#A6FFF4" },
  harness: METAC_COLORS.orange[700],
  customTop: METAC_COLORS.gray[800],
  customOther: METAC_COLORS.gray[500],
  human: METAC_COLORS.purple[700],
  trend: METAC_COLORS["mc-option"][3],
};

const CHART_HEIGHT_DESKTOP = 560;
const CHART_HEIGHT_MOBILE = 460;
const MIN_CHART_WIDTH = 300;
const PADDING_DESKTOP: Padding = { top: 36, bottom: 48, left: 50, right: 16 };
const PADDING_MOBILE: Padding = { top: 36, bottom: 48, left: 32, right: 4 };
const COLUMN_GAP_SHARE = 0.03;
const COLUMN_WIDTH_SHARE = 0.22;
const DODGE_PX = 9;
const DODGE_PX_MOBILE = 4;
const LABEL_EDGE_PX = 80;
const ARROW_HEAD_PX = 8;
const CUSTOM_DOT_GAP_PX = 6.5;
const Y_MARGIN = 3;
const Y_STEP = 10;
const Y_BOUND_STEP = 5;
const EMPTY_CHART_START = Date.UTC(2024, 0, 1);
const FONT = "system-ui, sans-serif";

function pointHoverText(prefix: string, point: ScoredPoint): string {
  const preliminary = point.preliminary
    ? `, preliminary (${point.questions} questions)`
    : `, ${point.questions} questions`;
  return `${prefix}: ${point.score.toFixed(1)}${formatInterval(point)}${preliminary}`;
}

function dodgeInPixels(
  xs: number[],
  minX: number,
  xUnitsPerPx: number,
  gapPx: number,
  maxX: number
): number[] {
  let previousPx = -Infinity;
  const pxs = xs.map((x) => {
    let px = (x - minX) / xUnitsPerPx;
    if (px - previousPx < gapPx) px = previousPx + gapPx;
    previousPx = px;
    return px;
  });
  const overflowPx = Math.max(0, previousPx - (maxX - minX) / xUnitsPerPx);
  return pxs.map((px) => minX + (px - overflowPx) * xUnitsPerPx);
}

function swarmOffsetsPx(
  scores: number[],
  yUnitsPerPx: number,
  maxOffsetPx: number
): number[] {
  const candidates = [0];
  for (let step = 1; step * CUSTOM_DOT_GAP_PX <= maxOffsetPx; step++) {
    candidates.push(step * CUSTOM_DOT_GAP_PX, -step * CUSTOM_DOT_GAP_PX);
  }
  const placed: { xPx: number; yPx: number }[] = [];
  return scores.map((score) => {
    const yPx = score / yUnitsPerPx;
    const xPx =
      candidates.find((candidate) =>
        placed.every(
          (point) =>
            Math.hypot(point.xPx - candidate, point.yPx - yPx) >=
            CUSTOM_DOT_GAP_PX
        )
      ) ?? 0;
    placed.push({ xPx, yPx });
    return xPx;
  });
}

function formatTick(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.toLocaleString("en-US", { month: "short" })} '${String(date.getFullYear()).slice(2)}`;
}

export function PerformanceLayersChart({
  layers,
  visible,
  onHoverTextChange,
}: Props) {
  const { theme, getThemeColor } = useAppTheme();
  const chartTheme = theme === "dark" ? darkTheme : lightTheme;
  const isSmallScreen = !useBreakpoint("sm");
  const padding = isSmallScreen ? PADDING_MOBILE : PADDING_DESKTOP;
  const fontSize = isSmallScreen ? 10 : 12;

  const { ref: containerRef, width: containerWidth } =
    useContainerSize<HTMLDivElement>();
  const chartWidth = Math.max(containerWidth, MIN_CHART_WIDTH);
  const chartHeight = isSmallScreen
    ? CHART_HEIGHT_MOBILE
    : CHART_HEIGHT_DESKTOP;

  const hasCustomColumn =
    layers.topCustomBots.length > 0 ||
    layers.otherCustomBots.length > 0 ||
    layers.harnesses.length > 0;

  const geometry = useMemo(() => {
    const dates = [
      ...layers.models.map((point) => +point.releaseDate),
      ...layers.agentPairs.map((pair) => +pair.releaseDate),
    ];
    const minDate = dates.length ? Math.min(...dates) : EMPTY_CHART_START;
    const maxDate = dates.length
      ? Math.max(...dates)
      : EMPTY_CHART_START + 365 * 864e5;
    const dateSpan = Math.max(maxDate - minDate, 30 * 864e5);
    const datePad = dateSpan * 0.02;
    const minX = minDate - datePad;
    const separatorX = maxDate + datePad + dateSpan * COLUMN_GAP_SHARE;
    const columnWidth = hasCustomColumn ? dateSpan * COLUMN_WIDTH_SHARE : 0;
    const maxX = hasCustomColumn ? separatorX + columnWidth : maxDate + datePad;

    const scaleScores = [
      ...layers.models.map((point) => point.score),
      ...layers.agentPairs.flatMap((pair) => [
        pair.agent.score,
        ...(pair.singlePrompt ? [pair.singlePrompt.score] : []),
      ]),
      ...layers.harnesses.map((point) => point.score),
      ...layers.topCustomBots.map((point) => point.score),
      ...layers.humanBaselines.map((baseline) => baseline.score),
    ];
    const yMin =
      Math.floor((Math.min(0, ...scaleScores) - Y_MARGIN) / Y_BOUND_STEP) *
      Y_BOUND_STEP;
    const yMax =
      Math.ceil((Math.max(0, ...scaleScores) + Y_MARGIN) / Y_BOUND_STEP) *
      Y_BOUND_STEP;

    const plotWidth = chartWidth - padding.left - padding.right;
    const plotHeight = chartHeight - padding.top - padding.bottom;
    const xUnitsPerPx = (maxX - minX) / plotWidth;
    const yUnitsPerPx = (yMax - yMin) / plotHeight;
    return {
      minDate,
      maxDate,
      minX,
      maxX,
      separatorX,
      columnCenterX: separatorX + columnWidth / 2,
      columnWidthPx: columnWidth / xUnitsPerPx,
      yMin,
      yMax,
      xUnitsPerPx,
      yUnitsPerPx,
      toPxX: (x: number) => padding.left + (x - minX) / xUnitsPerPx,
      toPxY: (y: number) => padding.top + (yMax - y) / yUnitsPerPx,
    };
  }, [layers, hasCustomColumn, chartWidth, chartHeight, padding]);

  const frontier = useMemo(() => {
    const points = frontierPoints(layers, visible.agents);
    return {
      names: new Set(points.map((point) => point.name)),
      trend: generateTrendLineData(points, geometry.minX, geometry.maxDate),
    };
  }, [layers, visible.agents, geometry.minX, geometry.maxDate]);

  const modelData = useMemo(() => {
    const data = layers.models.map((point) => ({
      x: +point.releaseDate,
      y: point.score,
      name: point.name,
      isAgentTwin: !!point.isAgentTwin,
      hoverText: `${pointHoverText(point.name, point)}, released ${point.releaseDate.toISOString().slice(0, 10)}`,
    }));
    const best = data.reduce<(typeof data)[number] | null>(
      (top, point) => (!top || point.y > top.y ? point : top),
      null
    );
    return {
      points: data.map((point) => ({
        ...point,
        isSota: frontier.names.has(point.name),
      })),
      best,
    };
  }, [layers.models, frontier.names]);

  const agentMarks = useMemo(() => {
    const xs = dodgeInPixels(
      layers.agentPairs.map((pair) => +pair.releaseDate),
      geometry.minX,
      geometry.xUnitsPerPx,
      isSmallScreen ? DODGE_PX_MOBILE : DODGE_PX,
      geometry.separatorX - geometry.xUnitsPerPx * DODGE_PX
    );
    const headOffset = ARROW_HEAD_PX * geometry.yUnitsPerPx;
    return layers.agentPairs.map((pair, index) => {
      const x = xs[index] ?? +pair.releaseDate;
      const single = pair.singlePrompt;
      const direction = single && pair.agent.score < single.score ? -1 : 1;
      const gain = single
        ? ` (${direction > 0 ? "+" : ""}${(pair.agent.score - single.score).toFixed(1)} over single prompt)`
        : "";
      return {
        x,
        agent: {
          x,
          y: pair.agent.score,
          name: pair.agent.name,
          isSota: frontier.names.has(pair.agent.name),
          hoverText: pointHoverText(pair.agent.name, pair.agent) + gain,
        },
        single: single
          ? {
              x,
              y: single.score,
              preliminary: single.preliminary,
              hoverText: pointHoverText(`${single.name} single prompt`, single),
            }
          : null,
        head:
          single && Math.abs(pair.agent.score - single.score) > headOffset * 2
            ? {
                x,
                y: pair.agent.score - direction * headOffset,
                symbol: direction > 0 ? "triangleUp" : "triangleDown",
              }
            : null,
      };
    });
  }, [
    layers.agentPairs,
    frontier.names,
    geometry.minX,
    geometry.xUnitsPerPx,
    geometry.yUnitsPerPx,
    geometry.separatorX,
    isSmallScreen,
  ]);

  const columnMarks = useMemo(() => {
    const maxOffsetPx = Math.max(geometry.columnWidthPx / 2 - 6, 0);
    const otherVisible = layers.otherCustomBots.filter(
      (point) => point.score >= geometry.yMin
    );
    const swarmPoints: {
      point: ScoredPoint;
      kind: "harness" | "top" | "other";
      label: string;
    }[] = [
      ...layers.harnesses.map((point) => ({
        point,
        kind: "harness" as const,
        label: `${point.name} (coding harness)`,
      })),
      ...layers.topCustomBots.map((point, index) => ({
        point,
        kind: "top" as const,
        label: `#${index + 1} ${point.name}`,
      })),
      ...otherVisible.map((point) => ({
        point,
        kind: "other" as const,
        label: point.name,
      })),
    ];
    const offsets = swarmOffsetsPx(
      swarmPoints.map(({ point }) => point.score),
      geometry.yUnitsPerPx,
      maxOffsetPx
    );
    const marks = swarmPoints.map(({ point, kind, label }, index) => ({
      kind,
      x: geometry.columnCenterX + (offsets[index] ?? 0) * geometry.xUnitsPerPx,
      y: point.score,
      name: point.name,
      hoverText: pointHoverText(label, point),
    }));
    return {
      harnesses: marks.filter((mark) => mark.kind === "harness"),
      top: marks.filter((mark) => mark.kind === "top"),
      other: marks.filter((mark) => mark.kind === "other"),
      belowCount: layers.otherCustomBots.length - otherVisible.length,
    };
  }, [
    layers.topCustomBots,
    layers.otherCustomBots,
    layers.harnesses,
    geometry,
  ]);

  const baselines = layers.humanBaselines.filter(
    (baseline) => visible[baseline.kind]
  );

  const xTicks = useMemo(() => {
    const monthStep = isSmallScreen ? 12 : 6;
    const start = new Date(geometry.minDate);
    const tick = new Date(
      start.getFullYear(),
      Math.ceil(start.getMonth() / monthStep) * monthStep,
      1
    );
    const ticks: number[] = [];
    while (+tick <= geometry.maxDate) {
      ticks.push(+tick);
      tick.setMonth(tick.getMonth() + monthStep);
    }
    return ticks;
  }, [geometry.minDate, geometry.maxDate, isSmallScreen]);

  const yTicks = d3Range(
    Math.ceil(geometry.yMin / Y_STEP) * Y_STEP,
    geometry.yMax + 1,
    Y_STEP
  );
  const gridStroke = getThemeColor(METAC_COLORS.gray[500]);
  const tickColor = getThemeColor(METAC_COLORS.gray[500]);
  const labelColor = getThemeColor(METAC_COLORS.gray[700]);
  const hoverable = (datum: unknown) =>
    (datum as Partial<HoverDatum>).hoverText ?? null;

  const bestAgent = agentMarks.reduce<(typeof agentMarks)[number] | null>(
    (top, mark) => (!top || mark.agent.y > top.agent.y ? mark : top),
    null
  );
  const textLabels = isSmallScreen
    ? []
    : [
        ...(visible.models && modelData.best
          ? [
              {
                x: modelData.best.x,
                y: modelData.best.y,
                text: modelData.best.name,
                color: LAYER_COLORS.model,
                anchor:
                  geometry.toPxX(modelData.best.x) >
                  chartWidth - padding.right - LABEL_EDGE_PX
                    ? ("end" as const)
                    : ("middle" as const),
                dx: 0,
                dy: -12,
              },
            ]
          : []),
        ...(visible.agents && bestAgent
          ? [
              {
                x: bestAgent.agent.x,
                y: bestAgent.agent.y,
                text: bestAgent.agent.name,
                color: LAYER_COLORS.agent,
                anchor: "end" as const,
                dx: -10,
                dy: 0,
              },
            ]
          : []),
        ...(visible.topCustomBots
          ? columnMarks.top.slice(0, 2).map((mark) => ({
              x: mark.x,
              y: mark.y,
              text: mark.name,
              color: LAYER_COLORS.customTop,
              anchor: "end" as const,
              dx: -10,
              dy: 0,
            }))
          : []),
      ];

  return (
    <div
      ref={containerRef}
      className="relative w-full"
      style={{ minHeight: chartHeight }}
      onMouseLeave={() => onHoverTextChange(null)}
    >
      {containerWidth === 0 ? (
        <div className="h-[460px] w-full animate-pulse rounded-md bg-gray-200 dark:bg-gray-800 sm:h-[560px]" />
      ) : (
        <VictoryChart
          width={chartWidth}
          height={chartHeight}
          theme={chartTheme}
          padding={padding}
          domain={{
            x: [geometry.minX, geometry.maxX],
            y: [geometry.yMin, geometry.yMax],
          }}
          containerComponent={
            <VictoryVoronoiContainer
              voronoiBlacklist={[/^line-/, /^label-/, /^head-/]}
              radius={24}
              style={{ touchAction: "pan-y" }}
              onActivated={(points: unknown[]) =>
                onHoverTextChange(points[0] ? hoverable(points[0]) : null)
              }
            />
          }
        >
          <VictoryAxis
            orientation="bottom"
            offsetY={padding.bottom}
            tickValues={xTicks}
            tickFormat={formatTick}
            style={{
              axis: { stroke: "transparent" },
              ticks: { stroke: "transparent" },
              tickLabels: { fontSize, fill: tickColor, fontFamily: FONT },
              grid: {
                stroke: gridStroke,
                strokeDasharray: "3,3",
                opacity: 0.25,
              },
            }}
          />
          <VictoryAxis
            dependentAxis
            tickValues={yTicks}
            style={{
              axis: { stroke: "transparent" },
              ticks: { stroke: "transparent" },
              tickLabels: {
                fontSize,
                fill: tickColor,
                fontFamily: FONT,
                fontFeatureSettings: '"tnum"',
              },
              grid: {
                stroke: gridStroke,
                strokeDasharray: "3,3",
                opacity: 0.25,
              },
            }}
            label="Forecasting Score"
            axisLabelComponent={
              <VictoryLabel
                angle={-90}
                dy={isSmallScreen ? 0 : -10}
                style={{
                  fontSize: isSmallScreen ? 10 : 13,
                  fill: labelColor,
                  fontFamily: FONT,
                  fontWeight: 500,
                }}
              />
            }
          />

          {hasCustomColumn && (
            <VictoryLine
              name="line-separator"
              data={[
                { x: geometry.separatorX, y: geometry.yMin },
                { x: geometry.separatorX, y: geometry.yMax },
              ]}
              style={{
                data: { stroke: gridStroke, strokeWidth: 1, opacity: 0.6 },
              }}
            />
          )}
          {hasCustomColumn && (
            <VictoryLabel
              x={geometry.toPxX(geometry.columnCenterX)}
              y={padding.top - 14}
              textAnchor="middle"
              text={
                isSmallScreen ? "Last 5 mo." : "Custom Bots · last 5 months"
              }
              style={{
                fontSize,
                fontWeight: 600,
                fill: labelColor,
                fontFamily: FONT,
              }}
            />
          )}
          {hasCustomColumn &&
            visible.otherCustomBots &&
            columnMarks.belowCount > 0 && (
              <VictoryLabel
                x={chartWidth - padding.right}
                y={chartHeight - padding.bottom + 18}
                textAnchor="end"
                text={`▼ ${columnMarks.belowCount} below ${geometry.yMin}`}
                style={{ fontSize, fill: tickColor, fontFamily: FONT }}
              />
            )}

          {baselines.map((baseline) => (
            <VictoryLine
              key={baseline.kind}
              name={`line-${baseline.kind}`}
              data={[
                { x: geometry.minX, y: baseline.score },
                { x: geometry.maxX, y: baseline.score },
              ]}
              style={{
                data: {
                  stroke: getThemeColor(LAYER_COLORS.human),
                  strokeWidth: 1.5,
                  strokeDasharray:
                    baseline.kind === "individualPros" ? "2,3" : "6,5",
                },
              }}
            />
          ))}
          {baselines.map((baseline) => (
            <VictoryLabel
              key={`label-${baseline.kind}`}
              x={padding.left + 6}
              y={
                geometry.toPxY(baseline.score) +
                (baseline.kind === "individualPros" ? 12 : -8)
              }
              text={`${baseline.name} ${baseline.score.toFixed(1)}`}
              style={{
                fontSize,
                fontWeight: 600,
                fill: getThemeColor(LAYER_COLORS.human),
                fontFamily: FONT,
              }}
            />
          ))}

          {visible.trend && frontier.trend.length > 1 && (
            <VictoryLine
              name="line-trend"
              data={frontier.trend}
              style={{
                data: {
                  stroke: getThemeColor(LAYER_COLORS.trend),
                  strokeWidth: 1.5,
                  strokeDasharray: "6,5",
                },
              }}
            />
          )}

          {visible.models && (
            <VictoryScatter
              name="models"
              data={modelData.points.filter(
                (point) => !(visible.agents && point.isAgentTwin)
              )}
              size={({ datum }: CallbackArgs) => (datum?.isSota ? 5 : 3.5)}
              style={{
                data: {
                  fill: getThemeColor(LAYER_COLORS.model),
                  fillOpacity: ({ datum }: CallbackArgs) =>
                    datum?.isSota ? 1 : 0.45,
                },
              }}
            />
          )}

          {visible.agents &&
            agentMarks.map((mark, index) =>
              mark.single ? (
                <VictoryLine
                  key={`arrow-${index}`}
                  name={`line-arrow-${index}`}
                  data={[
                    { x: mark.x, y: mark.single.y },
                    { x: mark.x, y: mark.head?.y ?? mark.agent.y },
                  ]}
                  style={{
                    data: {
                      stroke: getThemeColor(LAYER_COLORS.agent),
                      strokeWidth: 2,
                    },
                  }}
                />
              ) : null
            )}
          {visible.agents && (
            <VictoryScatter
              name="head-arrows"
              data={agentMarks.flatMap((mark) =>
                mark.head ? [mark.head] : []
              )}
              size={4}
              symbol={({ datum }: CallbackArgs) => datum?.symbol}
              style={{ data: { fill: getThemeColor(LAYER_COLORS.agent) } }}
            />
          )}
          {visible.agents && (
            <VictoryScatter
              name="agent-singles"
              data={agentMarks.flatMap((mark) =>
                mark.single ? [mark.single] : []
              )}
              size={4}
              style={{
                data: {
                  fill: ({ datum }: CallbackArgs) =>
                    datum?.preliminary
                      ? getThemeColor(METAC_COLORS.gray[0])
                      : getThemeColor(LAYER_COLORS.model),
                  stroke: getThemeColor(LAYER_COLORS.model),
                  strokeWidth: 2,
                },
              }}
            />
          )}
          {visible.agents && (
            <VictoryScatter
              name="agents"
              data={agentMarks.map((mark) => mark.agent)}
              size={({ datum }: CallbackArgs) => (datum?.isSota ? 6.5 : 5)}
              symbol="diamond"
              style={{ data: { fill: getThemeColor(LAYER_COLORS.agent) } }}
            />
          )}

          {visible.otherCustomBots && (
            <VictoryScatter
              name="custom-other"
              data={columnMarks.other}
              size={2.2}
              style={{
                data: {
                  fill: getThemeColor(LAYER_COLORS.customOther),
                  fillOpacity: 0.55,
                },
              }}
            />
          )}
          {visible.topCustomBots && (
            <VictoryScatter
              name="custom-top"
              data={columnMarks.top}
              size={4}
              symbol="square"
              style={{ data: { fill: getThemeColor(LAYER_COLORS.customTop) } }}
            />
          )}
          {visible.harnesses && (
            <VictoryScatter
              name="harnesses"
              data={columnMarks.harnesses}
              size={5}
              symbol="diamond"
              style={{ data: { fill: getThemeColor(LAYER_COLORS.harness) } }}
            />
          )}

          {textLabels.map((label) => (
            <VictoryLabel
              key={`label-${label.text}`}
              x={geometry.toPxX(label.x)}
              y={geometry.toPxY(label.y)}
              dx={label.dx}
              dy={label.dy}
              textAnchor={label.anchor}
              verticalAnchor="middle"
              text={label.text}
              style={{
                fontSize,
                fontWeight: 600,
                fill: getThemeColor(label.color),
                fontFamily: FONT,
              }}
            />
          ))}
        </VictoryChart>
      )}
    </div>
  );
}

export default PerformanceLayersChart;
