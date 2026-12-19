"use client";
import { isNil, merge } from "lodash";
import React, { FC, useEffect, useMemo, useRef } from "react";
import {
  Tuple,
  VictoryArea,
  VictoryAxis,
  VictoryBar,
  VictoryChart,
  VictoryContainer,
  VictoryLine,
  VictoryScatter,
  VictoryThemeDefinition,
} from "victory";

import { CHART_DASH } from "@/constants/chart_dash";
import { darkTheme, lightTheme } from "@/constants/chart_theme";
import { CHART_FONT_STYLE } from "@/constants/chart_typography";
import { METAC_COLORS } from "@/constants/colors";
import useAppTheme from "@/hooks/use_app_theme";
import useContainerSize from "@/hooks/use_container_size";
import { ScaleDirection } from "@/types/charts";
import {
  GraphingQuestionProps,
  Question,
  QuestionType,
} from "@/types/question";
import { generateScale } from "@/utils/charts/axis";
import { FEED_CHART_TARGET_POINTS, lttb } from "@/utils/charts/lttb";
import {
  ContinuousAreaGraphInput,
  generateNumericAreaGraph,
  NumericPredictionGraph,
} from "@/utils/charts/minified_area";
import { getResolutionPoint } from "@/utils/charts/resolution";
import { cdfToPmf } from "@/utils/math";

const BOTTOM_PADDING = 15;
const HORIZONTAL_PADDING = 10;

type Props = {
  question: Question | GraphingQuestionProps;
  data: ContinuousAreaGraphInput;
  height?: number;
  width?: number;
  extraTheme?: VictoryThemeDefinition;
  hideCP?: boolean;
  hideLabels?: boolean;
  shortLabels?: boolean;
  alignChartTabs?: boolean;
  forceTickCount?: number;
  variant?: "feed" | "question";
  colorOverride?: string;
  showBaseline?: boolean;
  minMaxLabelsOnly?: boolean;
  onChartReady?: () => void;
};

const MinifiedContinuousAreaChart: FC<Props> = ({
  question,
  data,
  height = 150,
  width = undefined,
  extraTheme,
  hideCP,
  hideLabels = false,
  shortLabels = false,
  alignChartTabs,
  forceTickCount,
  variant = "question",
  colorOverride,
  showBaseline = false,
  minMaxLabelsOnly = false,
  onChartReady,
}) => {
  const { ref: chartContainerRef, width: containerWidth } =
    useContainerSize<HTMLDivElement>();
  const chartWidth = width || containerWidth;
  const prevWidth = useRef(0);
  useEffect(() => {
    if (!prevWidth.current && chartWidth && onChartReady) {
      onChartReady();
    }
    prevWidth.current = chartWidth;
  }, [onChartReady, chartWidth]);
  const { theme, getThemeColor } = useAppTheme();
  const chartTheme = theme === "dark" ? darkTheme : lightTheme;
  const actualTheme = extraTheme
    ? merge({}, chartTheme, extraTheme)
    : chartTheme;

  const discrete = question.type === QuestionType.Discrete;

  const charts = useMemo(() => {
    const parsedData = hideCP ? [] : data;

    const chartData: NumericPredictionGraph[] = [];
    for (const datum of parsedData) {
      const { pmf, cdf, componentCdfs } = datum;
      chartData.push(
        generateNumericAreaGraph({
          pmf,
          cdf,
          graphType: "pmf",
          type: datum.type,
          question,
        })
      );
      if (componentCdfs && componentCdfs.length > 1) {
        for (const componentCdf of componentCdfs) {
          chartData.push(
            generateNumericAreaGraph({
              pmf: cdfToPmf(componentCdf),
              cdf: componentCdf,
              graphType: "pmf",
              type: "user_components",
              question,
            })
          );
        }
      }
    }
    if (variant === "feed" && question.type !== QuestionType.Discrete) {
      return chartData.map((chart) => ({
        ...chart,
        graphLine: lttb(chart.graphLine, FEED_CHART_TARGET_POINTS),
      }));
    }
    return chartData;
  }, [data, hideCP, question, variant]);

  const { xDomain, yDomain } = useMemo<{
    xDomain: Tuple<number>;
    yDomain: Tuple<number>;
  }>(() => {
    if (question.type !== QuestionType.Discrete) {
      const maxValue = Math.max(
        ...data.map((x) => x.pmf.slice(1, x.pmf.length - 1)).flat()
      );
      return {
        xDomain: [0, 1],
        yDomain: [0, 1.2 * (maxValue <= 0 ? 1 : maxValue)],
      };
    }
    const xDomain: Tuple<number> = [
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
    return {
      xDomain: xDomain,
      yDomain: [0, Math.min(1, 1.2 * (maxValue <= 0 ? 1 : maxValue))],
    };
  }, [data, question.type, charts]);

  const xScale = useMemo(
    () =>
      generateScale({
        displayType: question.type,
        axisLength: chartWidth,
        direction: ScaleDirection.Horizontal,
        domain: xDomain,
        shortLabels,
        adjustLabels: true,
        question: question,
        forceTickCount,
        alwaysShowTicks: true,
      }),
    [chartWidth, question, xDomain, shortLabels, forceTickCount]
  );
  const yScale = useMemo(
    () =>
      generateScale({
        displayType: QuestionType.Binary,
        axisLength: height - BOTTOM_PADDING,
        direction: ScaleDirection.Vertical,
        domain: yDomain,
        zoomedDomain: yDomain,
        adjustLabels: true,
      }),
    [height, yDomain]
  );

  const resolutionPoint =
    !isNil(question.resolution) && question.resolution !== ""
      ? getResolutionPoint({
          questionType: question.type,
          resolution: question.resolution,
          resolveTime: 1,
          scaling: question.scaling,
          inboundOutcomeCount: question.inbound_outcome_count,
        })
      : null;

  const horizontalPadding = useMemo(() => {
    const needsDiscreteLabelPadding =
      question.type === QuestionType.Discrete &&
      !hideLabels &&
      !minMaxLabelsOnly;

    if (alignChartTabs || needsDiscreteLabelPadding) {
      const labels = yScale.ticks.map((tick) => yScale.tickFormat(tick));
      const longestLabelLength = Math.max(
        ...labels.map((label) => label.length)
      );
      const longestLabelWidth = Math.max(5, longestLabelLength) * 5;

      return HORIZONTAL_PADDING + longestLabelWidth;
    }

    return HORIZONTAL_PADDING;
  }, [yScale, question.type, alignChartTabs, hideLabels, minMaxLabelsOnly]);

  const barWidth = useMemo(() => {
    if (question.type !== QuestionType.Discrete) {
      return (chartWidth - 30) / (1.07 * ((data.at(0)?.cdf.length || 200) - 1));
    }
    const openBoundCount =
      (question.open_lower_bound ? 1 : 0) + (question.open_upper_bound ? 1 : 0);
    return (
      (chartWidth - horizontalPadding) /
      (1.09 * ((question.inbound_outcome_count || 200) + openBoundCount))
    );
  }, [chartWidth, data, question, horizontalPadding]);

  const bottomPadding = useMemo(() => {
    // When labels are hidden, use minimal padding (just 2-3px for visual spacing)
    // When labels are shown, use full padding to accommodate text
    // However, if there's a resolution point, we need extra padding to prevent clipping
    const hasResolution =
      !isNil(question.resolution) && question.resolution !== "";
    const wantsAnyXLabels = !hideCP && (!hideLabels || minMaxLabelsOnly);
    if (wantsAnyXLabels) return BOTTOM_PADDING;
    const baseMinimalPadding = hasResolution ? 8 : 3; // Extra padding for resolution diamond
    return baseMinimalPadding;
  }, [hideCP, hideLabels, minMaxLabelsOnly, question.resolution]);

  return (
    <div ref={chartContainerRef} className="h-full w-full" style={{ height }}>
      {!!chartWidth && (
        <VictoryChart
          width={chartWidth}
          height={height}
          theme={actualTheme}
          padding={{
            top: 0,
            left: horizontalPadding,
            bottom: bottomPadding,
            right: horizontalPadding,
          }}
          domain={{ x: xDomain, y: yDomain }}
          containerComponent={
            <VictoryContainer
              style={{
                pointerEvents: "auto",
                userSelect: "auto",
                touchAction: "auto",
              }}
            />
          }
        >
          {showBaseline && (
            <VictoryLine
              data={[
                { x: xDomain[0], y: yDomain[0] },
                { x: xDomain[1], y: yDomain[0] },
              ]}
              style={{
                data: {
                  stroke: colorOverride
                    ? colorOverride
                    : getThemeColor(METAC_COLORS.olive["700"]),
                  strokeWidth: 1,
                },
              }}
            />
          )}
          {charts
            .filter((chart) => chart.type !== "user_components")
            .map((chart, index) => {
              if (!discrete) {
                return (
                  <VictoryArea
                    key={`area-${index}`}
                    data={chart.graphLine}
                    y0={yDomain[0]}
                    style={{
                      data: {
                        fill: (() => {
                          if (colorOverride) return colorOverride;
                          if (extraTheme?.area?.style?.data?.fill) {
                            return extraTheme.area.style.data.fill;
                          }
                          switch (chart.color) {
                            case "orange":
                              return getThemeColor(
                                METAC_COLORS.orange[
                                  chart.type === "user" ? "500" : "400"
                                ]
                              );
                            case "green":
                              return getThemeColor(METAC_COLORS.olive["500"]);
                            case "gray":
                              return getThemeColor(METAC_COLORS.gray["500"]);
                            case "purple":
                              return getThemeColor(METAC_COLORS.purple["500"]);
                            default:
                              return undefined;
                          }
                        })(),
                        opacity: chart.type === "user_previous" ? 0.1 : 0.3,
                      },
                    }}
                  />
                );
              }
              return (
                <VictoryBar
                  key={`bar-${index}`}
                  data={chart.graphLine}
                  y0={yDomain[0]}
                  style={{
                    data: {
                      fill: (() => {
                        if (extraTheme?.area?.style?.data?.fill) {
                          return extraTheme.area.style.data.fill;
                        }
                        switch (chart.color) {
                          case "orange":
                            return getThemeColor(
                              METAC_COLORS.orange[
                                chart.type === "user" ? "500" : "400"
                              ]
                            );
                          case "green":
                            return getThemeColor(METAC_COLORS.olive["500"]);
                          case "gray":
                            return getThemeColor(METAC_COLORS.gray["500"]);
                          case "purple":
                            return getThemeColor(METAC_COLORS.purple["500"]);
                          default:
                            return undefined;
                        }
                      })(),
                      opacity: chart.type === "user_previous" ? 0.1 : 0.3,
                    },
                  }}
                  barWidth={barWidth}
                />
              );
            })}

          {/* Upper edge border lines */}
          {charts
            .filter((chart) => chart.type !== "user_components")
            .map((chart, index) => (
              <VictoryLine
                key={`border-${index}`}
                data={chart.graphLine}
                interpolation={discrete ? "step" : undefined}
                style={{
                  data: {
                    stroke: (() => {
                      if (colorOverride) return colorOverride;
                      switch (chart.color) {
                        case "orange":
                          return getThemeColor(METAC_COLORS.orange["600"]);
                        case "green":
                          return getThemeColor(METAC_COLORS.olive["700"]);
                        case "gray":
                          return getThemeColor(METAC_COLORS.gray["600"]);
                        case "purple":
                          return getThemeColor(METAC_COLORS.purple["700"]);
                        default:
                          return getThemeColor(METAC_COLORS.olive["700"]);
                      }
                    })(),
                    strokeWidth: 1,
                    fill: "none",
                  },
                }}
              />
            ))}

          <VictoryAxis
            tickValues={xScale.ticks}
            tickFormat={(tick: number, index?: number, ticks?: number[]) => {
              if (hideCP) return "";

              if (hideLabels && !minMaxLabelsOnly) return "";

              if (minMaxLabelsOnly) {
                const last = (ticks?.length ?? 0) - 1;
                if (index === 0 || index === last)
                  return xScale.tickFormat(tick);
                return "";
              }

              return xScale.tickFormat(tick);
            }}
            style={{
              ticks: {
                strokeWidth: 1,
                stroke: "transparent",
              },
              axis: {
                stroke: getThemeColor(METAC_COLORS.olive["100"]),
                strokeWidth: 0,
                strokeDasharray: CHART_DASH.grid,
              },
              tickLabels: {
                ...CHART_FONT_STYLE.tick,
                fontSize: variant === "feed" ? 10 : 8,
                textAnchor: ({ index, ticks }) =>
                  // We want first and last labels be aligned against area boundaries
                  index === 0
                    ? "start"
                    : index === ticks.length - 1
                      ? "end"
                      : "middle",
                fill: getThemeColor(METAC_COLORS.gray["500"]),
              },
            }}
          />
          {charts.map((chart, k) =>
            chart.verticalLines.map((line, index) =>
              index === 1 && chart.color !== "orange" ? (
                <VictoryLine
                  key={`${k}-${index}`}
                  data={[
                    { x: line.x, y: 0 },
                    { x: line.x, y: line.y },
                  ]}
                  style={{
                    data: {
                      stroke: (() => {
                        if (colorOverride) return colorOverride;
                        switch (chart.color) {
                          case "gray":
                            return getThemeColor(METAC_COLORS.gray["500"]);
                          case "purple":
                            return getThemeColor(METAC_COLORS.purple["700"]);
                          default:
                            return getThemeColor(METAC_COLORS.olive["700"]);
                        }
                      })(),
                      strokeWidth: 1,
                    },
                  }}
                />
              ) : null
            )
          )}
          {/* Circles at median line tops */}
          {charts.map((chart, k) =>
            chart.verticalLines.map((line, index) =>
              index === 1 && chart.color !== "orange" ? (
                <VictoryScatter
                  key={`median-circle-${k}-${index}`}
                  data={[{ x: line.x, y: line.y }]}
                  style={{
                    data: {
                      fill: (() => {
                        if (colorOverride) return colorOverride;
                        switch (chart.color) {
                          case "gray":
                            return getThemeColor(METAC_COLORS.gray["600"]);
                          case "purple":
                            return getThemeColor(METAC_COLORS.purple["800"]);
                          default:
                            return getThemeColor(METAC_COLORS.olive["800"]);
                        }
                      })(),
                      stroke: (() => {
                        if (colorOverride) return colorOverride;
                        switch (chart.color) {
                          case "gray":
                            return getThemeColor(METAC_COLORS.gray["600"]);
                          case "purple":
                            return getThemeColor(METAC_COLORS.purple["800"]);
                          default:
                            return getThemeColor(METAC_COLORS.olive["800"]);
                        }
                      })(),
                      strokeWidth: 1,
                    },
                  }}
                  size={3}
                />
              ) : null
            )
          )}

          {/* Resolution point */}
          {resolutionPoint && (
            <VictoryScatter
              data={[
                {
                  x: resolutionPoint.y,
                  y: yDomain[0], // Use bottom of domain
                  symbol: "diamond",
                  size: 3.5, // Much larger for visibility
                },
              ]}
              style={{
                data: {
                  stroke: getThemeColor(METAC_COLORS.purple["800"]),
                  fill: getThemeColor(METAC_COLORS.gray["0"]),
                  strokeWidth: 2,
                },
              }}
            />
          )}
        </VictoryChart>
      )}
    </div>
  );
};

export default React.memo(MinifiedContinuousAreaChart);
