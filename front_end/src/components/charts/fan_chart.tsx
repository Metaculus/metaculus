"use client";

import { isNil, merge } from "lodash";
import { FC, useCallback, useEffect, useMemo, useState } from "react";
import {
  VictoryArea,
  VictoryAxis,
  VictoryChart,
  VictoryContainer,
  VictoryLine,
  VictoryPortal,
  VictoryScatter,
  VictoryThemeDefinition,
  VictoryVoronoiContainer,
} from "victory";

import ChartFanTooltip from "@/components/charts/primitives/chart_fan_tooltip";
import FanPoint from "@/components/charts/primitives/fan_point";
import PredictionWithRange from "@/components/charts/primitives/prediction_with_range";
import ResolutionDiamond from "@/components/charts/primitives/resolution_diamond";
import ForecastAvailabilityChartOverflow from "@/components/post_card/chart_overflow";
import { CHART_DASH } from "@/constants/chart_dash";
import { CHART_STROKE_WIDTH } from "@/constants/chart_stroke";
import { darkTheme, lightTheme } from "@/constants/chart_theme";
import { METAC_COLORS } from "@/constants/colors";
import { useBreakpoint } from "@/hooks/tailwind";
import useAppTheme from "@/hooks/use_app_theme";
import useContainerSize from "@/hooks/use_container_size";
import { FanDatum, GroupFanDatum } from "@/types/charts";
import { PostGroupOfQuestions } from "@/types/post";
import { QuestionType, QuestionWithNumericForecasts } from "@/types/question";
import {
  getAxisLeftPadding,
  getAxisRightPadding,
  getTickLabelFontSize,
} from "@/utils/charts/axis";
import {
  buildFanChartData,
  getEmbedFanLegendItems,
  getEvenTicks,
  NormalizedFanDatum,
  normalizeGroupFanOptions,
  thinFanAxisLabels,
} from "@/utils/charts/fan";
import { calculateCharWidth } from "@/utils/charts/helpers";
import { getGroupForecastAvailability } from "@/utils/questions/forecastAvailability";

import { FanChartVariant, fanVariants } from "./fan_chart_variants";
import EmbedFanLegend from "./primitives/embed_fan_legend";
import IndexValueTooltip from "./primitives/index_value_tooltip";

type Props = {
  group?: PostGroupOfQuestions<QuestionWithNumericForecasts>;
  options?: FanDatum[];
  height?: number;
  yLabel?: string;
  withTooltip?: boolean;
  extraTheme?: VictoryThemeDefinition;
  pointSize?: number;
  hideCP?: boolean;
  variant?: FanChartVariant;
  fixedYDomain?: [number, number];
  isEmbedded?: boolean;
  optionsLimit?: number;
  forFeedPage?: boolean;
  onLegendHeightChange?: (height: number) => void;
  externalHighlightedLabel?: string | null;
  alignPlotLeft?: boolean;
};

const FanChart: FC<Props> = ({
  group,
  options,
  height = 220,
  yLabel,
  withTooltip = false,
  extraTheme,
  pointSize = 10,
  hideCP,
  variant,
  fixedYDomain,
  isEmbedded = false,
  optionsLimit,
  forFeedPage,
  onLegendHeightChange,
  externalHighlightedLabel,
  alignPlotLeft = false,
}) => {
  const effectiveVariant: FanChartVariant = variant ?? "default";

  const { ref: embedLegendRef, height: embedLegendHeight } =
    useContainerSize<HTMLDivElement>();

  useEffect(() => {
    if (!isEmbedded) return;
    if (!onLegendHeightChange) return;
    onLegendHeightChange(embedLegendHeight);
  }, [isEmbedded, embedLegendHeight, onLegendHeightChange]);
  const { ref: chartContainerRef, width: chartWidth } =
    useContainerSize<HTMLDivElement>();
  const { theme, getThemeColor } = useAppTheme();
  const chartTheme = theme === "dark" ? darkTheme : lightTheme;
  const actualTheme = extraTheme
    ? merge({}, chartTheme, extraTheme)
    : chartTheme;
  const tickLabelFontSize = getTickLabelFontSize(actualTheme);

  const [activePoint, setActivePoint] = useState<string | null>(null);
  const effectiveActivePoint = externalHighlightedLabel ?? activePoint;
  const isMobile = !useBreakpoint("md");

  // Dismiss active point on mobile when clicking outside
  useEffect(() => {
    if (!isMobile || !activePoint) return;

    const dismiss = () => setActivePoint(null);
    const onTouchOutside = (e: TouchEvent) => {
      if (
        chartContainerRef.current &&
        !chartContainerRef.current.contains(e.target as Node)
      ) {
        dismiss();
      }
    };

    document.addEventListener("touchstart", onTouchOutside, { passive: true });
    window.addEventListener("scroll", dismiss, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onTouchOutside);
      window.removeEventListener("scroll", dismiss);
    };
  }, [isMobile, activePoint, chartContainerRef]);

  const forecastAvailability = useMemo(() => {
    if (group) return getGroupForecastAvailability(group.questions);
    return { isEmpty: false, cpRevealsOn: null };
  }, [group]);

  const normOptions: NormalizedFanDatum[] = useMemo(() => {
    if (options?.length) {
      const firstType = options[0]?.type ?? QuestionType.Numeric;
      return options.map((o) => ({
        name: o.name,
        communityQuartiles: o.communityQuartiles ?? null,
        userQuartiles: o.userQuartiles ?? null,
        communityBounds: null,
        userBounds: null,
        resolved: Number.isFinite(o.resolvedValue ?? null),
        resolvedValue: o.resolvedValue ?? null,
        optionScaling: o.optionScaling ?? null,
        type: o.type ?? firstType,
      }));
    }
    if (!group) return [];
    const mapped = normalizeGroupFanOptions(group);
    return typeof optionsLimit === "number"
      ? mapped.slice(0, optionsLimit)
      : mapped;
  }, [group, options, optionsLimit]);

  const {
    communityLines,
    communityAreas,
    communityPoints,
    userPoints,
    resolutionPoints,
    emptyPoints,
    yScale,
    yDomain,
  } = useMemo(
    () =>
      buildFanChartData({
        options: normOptions,
        height,
        forceTickCount: fanVariants[effectiveVariant].forceTickCount,
        fixedYDomain,
        forFeedPage,
      }),
    [normOptions, height, effectiveVariant, fixedYDomain, forFeedPage]
  );

  const xCategories = useMemo(
    () => normOptions.map((o) => o.name),
    [normOptions]
  );

  const labels = adjustLabelsForDisplay(
    xCategories.map((name) => ({ name })),
    chartWidth,
    actualTheme
  );

  const { leftPadding, MIN_LEFT_PADDING } = useMemo(() => {
    return getAxisLeftPadding(yScale, tickLabelFontSize as number, yLabel);
  }, [yScale, tickLabelFontSize, yLabel]);
  const { rightPadding, MIN_RIGHT_PADDING } = useMemo(() => {
    return getAxisRightPadding(yScale, tickLabelFontSize as number, yLabel);
  }, [yScale, tickLabelFontSize, yLabel]);

  const maxLeftPadding = Math.max(leftPadding, MIN_LEFT_PADDING);
  const maxRightPadding = Math.max(rightPadding, MIN_RIGHT_PADDING);

  const v = fanVariants[effectiveVariant];
  const palette = v.palette({ getThemeColor });

  const embedGridTicks = useMemo(() => {
    if (!isEmbedded) return null;
    return getEvenTicks(yDomain, 5);
  }, [isEmbedded, yDomain]);

  const embedLabelTicks = useMemo(() => {
    if (!isEmbedded) return null;
    return getEvenTicks(yDomain, 3);
  }, [isEmbedded, yDomain]);

  const EMBED_SIDE_PAD = 10;

  const effectiveMaxLeftPadding = isEmbedded ? EMBED_SIDE_PAD : maxLeftPadding;
  const effectiveMaxRightPadding = isEmbedded
    ? Math.max(maxRightPadding, rightPadding, MIN_RIGHT_PADDING, 28)
    : maxRightPadding;

  const baseYAxisStyle = v.yAxisStyle({
    tickLabelFontSize,
    maxLeftPadding: effectiveMaxLeftPadding,
    maxRightPadding: effectiveMaxRightPadding,
    getThemeColor,
  });

  const shouldDisplayChart = !!chartWidth;

  const variantArgs = useMemo(
    () => ({
      chartWidth,
      yLabel,
      tickLabelFontSize,
      maxLeftPadding: effectiveMaxLeftPadding,
      maxRightPadding: effectiveMaxRightPadding,
      isEmbedded,
      forFeedPage,
      getThemeColor,
    }),
    [
      chartWidth,
      yLabel,
      tickLabelFontSize,
      effectiveMaxLeftPadding,
      effectiveMaxRightPadding,
      isEmbedded,
      forFeedPage,
      getThemeColor,
    ]
  );

  const chartPadding = useMemo(() => {
    const p = v.padding(variantArgs);
    if (!isEmbedded) {
      return alignPlotLeft ? { ...p, left: 0 } : p;
    }

    const safeRight = Math.max(
      typeof p.right === "number" ? p.right : 0,
      effectiveMaxRightPadding,
      MIN_RIGHT_PADDING,
      28
    );
    return {
      ...p,
      left: EMBED_SIDE_PAD,
      right: safeRight,
    };
  }, [
    v,
    variantArgs,
    isEmbedded,
    alignPlotLeft,
    effectiveMaxRightPadding,
    MIN_RIGHT_PADDING,
  ]);

  const bottomPadForPoints = v.padding(variantArgs).bottom;

  const tooltipOptions: GroupFanDatum[] = useMemo(
    () =>
      normOptions
        .filter(
          (
            o
          ): o is NormalizedFanDatum & {
            question: QuestionWithNumericForecasts;
          } => Boolean(o.question)
        )
        .map((o) => ({
          name: o.name,
          communityQuartiles: o.communityQuartiles,
          communityBounds: o.communityBounds,
          userQuartiles: o.userQuartiles,
          userBounds: o.userBounds,
          resolved: o.resolved,
          question: o.question,
        })),
    [normOptions]
  );

  const formatValue = useCallback(
    (v: number) => yScale.tickFormat(v),
    [yScale]
  );
  const getIndexValueForX = useMemo(() => {
    const map: Record<string, number | null> = {};
    for (const o of normOptions) {
      const val =
        o.resolved && typeof o.resolvedValue === "number"
          ? o.resolvedValue
          : (o.communityQuartiles?.median ?? null);
      map[o.name] = Number.isFinite(val as number) ? (val as number) : null;
    }
    return (xName: string) => map[xName] ?? null;
  }, [normOptions]);

  const tooltipConfig = useMemo(() => {
    if (effectiveVariant === "index") {
      return {
        labels: () => " ",
        voronoiDimension: "x" as const,
        labelComponent: (
          <IndexValueTooltip
            chartHeight={height}
            formatValue={formatValue}
            getValueForX={getIndexValueForX}
          />
        ),
      } as const;
    }
    return {
      labels: ({ datum }: { datum: { x: string } }) => datum.x,
      voronoiDimension: undefined,
      labelComponent: (
        <ChartFanTooltip
          chartHeight={height}
          options={tooltipOptions}
          hideCp={hideCP}
          forecastAvailability={forecastAvailability}
        />
      ),
    } as const;
  }, [
    effectiveVariant,
    height,
    formatValue,
    getIndexValueForX,
    tooltipOptions,
    hideCP,
    forecastAvailability,
  ]);

  const containerWithTooltip = (
    <VictoryVoronoiContainer
      voronoiBlacklist={[
        "communityFanArea",
        "userFanArea",
        "communityFanLine",
        "userFanLine",
      ]}
      style={{ touchAction: "pan-y" }}
      {...tooltipConfig}
      onActivated={(points: { x: string }[]) => {
        const x = points[0]?.x;
        if (!isNil(x)) {
          setActivePoint(x);
        }
      }}
    />
  );

  const embedLegendItems = useMemo(
    () =>
      isEmbedded ? getEmbedFanLegendItems(normOptions, yScale.tickFormat) : [],
    [isEmbedded, normOptions, yScale]
  );
  const isCompactEmbed = isEmbedded && !!chartWidth && chartWidth < 400;

  const mobilePinnedOption = useMemo(
    () =>
      effectiveActivePoint
        ? (tooltipOptions.find((o) => o.name === effectiveActivePoint) ?? null)
        : null,
    [effectiveActivePoint, tooltipOptions]
  );

  const pinnedBarX = useMemo(() => {
    if (!effectiveActivePoint) return 1;
    const dp = v.domainPadding(variantArgs).x[0];
    const leftEdge = chartPadding.left + dp;
    const rightEdge = chartWidth - chartPadding.right - dp;
    const idx = normOptions.findIndex((o) => o.name === effectiveActivePoint);
    return normOptions.length <= 1
      ? leftEdge
      : leftEdge + (idx / (normOptions.length - 1)) * (rightEdge - leftEdge);
  }, [
    effectiveActivePoint,
    v,
    variantArgs,
    chartPadding,
    chartWidth,
    normOptions,
  ]);

  const handleTouchBar = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isMobile || !withTooltip) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const touchX = (e.touches[0]?.clientX ?? 0) - rect.left;
    const dp = v.domainPadding(variantArgs).x[0];
    const leftEdge = chartPadding.left + dp;
    const rightEdge = chartWidth - chartPadding.right - dp;
    const n = normOptions.length;
    if (n === 0 || tooltipOptions.length === 0) return;

    let nearestName: string | null = null;
    let minDist = Infinity;
    for (const opt of tooltipOptions) {
      const idx = normOptions.findIndex((o) => o.name === opt.name);
      if (idx < 0) continue;
      const barX =
        n <= 1 ? leftEdge : leftEdge + (idx / (n - 1)) * (rightEdge - leftEdge);
      const dist = Math.abs(touchX - barX);
      if (dist < minDist) {
        minDist = dist;
        nearestName = opt.name;
      }
    }
    setActivePoint(nearestName);
  };

  return (
    <div className="w-full">
      {isEmbedded && (
        <div ref={embedLegendRef}>
          <EmbedFanLegend items={embedLegendItems} />
        </div>
      )}
      {!isCompactEmbed && (
        <div
          id="fan-graph-container"
          ref={chartContainerRef}
          className="relative w-full"
          style={{ height }}
          onTouchStartCapture={handleTouchBar}
          onTouchMove={handleTouchBar}
        >
          {shouldDisplayChart && (
            <VictoryChart
              width={chartWidth}
              height={height}
              theme={actualTheme}
              categories={xCategories.length ? { x: xCategories } : undefined}
              domain={{ y: yDomain }}
              domainPadding={v.domainPadding(variantArgs)}
              padding={chartPadding}
              containerComponent={
                withTooltip &&
                !isMobile &&
                !hideCP &&
                !forecastAvailability?.cpRevealsOn ? (
                  containerWithTooltip
                ) : (
                  <VictoryContainer
                    style={{
                      pointerEvents: "auto",
                      userSelect: "auto",
                      touchAction: isMobile ? "pan-y" : "auto",
                    }}
                  />
                )
              }
              events={[
                {
                  target: "parent",
                  eventHandlers: {
                    onMouseOutCapture: () => setActivePoint(null),
                  },
                },
              ]}
            >
              <VictoryAxis
                dependentAxis
                orientation="right"
                label={isEmbedded ? undefined : yLabel}
                tickValues={
                  isEmbedded && embedLabelTicks ? embedLabelTicks : yScale.ticks
                }
                tickFormat={yScale.tickFormat}
                style={{
                  ...baseYAxisStyle,
                  grid: isEmbedded ? { display: "none" } : baseYAxisStyle?.grid,
                }}
              />

              {isEmbedded && embedGridTicks && (
                <VictoryAxis
                  dependentAxis
                  tickValues={embedGridTicks}
                  tickFormat={() => ""}
                  orientation="right"
                  style={{
                    ...baseYAxisStyle,
                    tickLabels: {
                      ...baseYAxisStyle?.tickLabels,
                      display: "none",
                    },
                    grid: {
                      ...baseYAxisStyle?.grid,
                      strokeDasharray: CHART_DASH.grid,
                    },
                  }}
                />
              )}

              <VictoryPortal>
                <VictoryAxis
                  tickValues={xCategories}
                  tickFormat={hideCP ? () => "" : (_, i) => labels[i] ?? ""}
                  style={v.xAxisStyle({
                    tickLabelFontSize,
                    maxLeftPadding: effectiveMaxLeftPadding,
                    maxRightPadding: effectiveMaxRightPadding,
                    getThemeColor,
                  })}
                />
              </VictoryPortal>

              {!hideCP &&
                communityAreas.map((area, idx) => (
                  <VictoryArea
                    key={`c-area-${idx}`}
                    name={`communityFanArea-${idx}`}
                    data={area ?? []}
                    style={{
                      data: {
                        opacity: 0.3,
                        fill: ({ datum }) =>
                          datum?.resolved
                            ? getThemeColor(METAC_COLORS.purple["500"])
                            : palette.communityArea,
                      },
                    }}
                  />
                ))}
              {!hideCP &&
                communityLines.map((line, idx) => (
                  <VictoryLine
                    key={`c-line-${idx}`}
                    name={`communityFanLine-${idx}`}
                    data={line ?? []}
                    style={{
                      data: {
                        strokeOpacity: 1,
                        stroke: ({ datum }) =>
                          datum?.resolved
                            ? getThemeColor(METAC_COLORS.purple["700"])
                            : palette.communityLine,
                      },
                    }}
                  />
                ))}

              <VictoryScatter
                data={userPoints}
                dataComponent={<PredictionWithRange />}
              />

              {!hideCP && !forecastAvailability?.cpRevealsOn && (
                <VictoryScatter
                  data={communityPoints.map((p) => ({
                    ...p,
                    resolved: false,
                    symbol: "square",
                  }))}
                  style={{
                    data: {
                      fill: () => palette.communityPoint,
                      stroke: () => palette.communityPoint,
                      strokeWidth: CHART_STROKE_WIDTH.fanCommunityLine,
                      strokeOpacity: ({ datum }) =>
                        effectiveActivePoint === datum.x ? 0.3 : 0,
                    },
                  }}
                  dataComponent={
                    <FanPoint
                      activePoint={effectiveActivePoint}
                      pointSize={isEmbedded ? 8 : pointSize}
                      pointColor={palette.communityPoint}
                      bottomPadding={bottomPadForPoints}
                    />
                  }
                />
              )}

              {resolutionPoints.map((point) => {
                if (
                  point.placement &&
                  (point.placement === "below" || point.placement === "above")
                ) {
                  return (
                    <VictoryPortal key={`res-portal-${point.x}`}>
                      <VictoryScatter
                        data={[
                          {
                            ...point,
                            // anchor diamond to bottom/top band
                            y: point.placement === "below" ? 0 : 1,
                          },
                        ]}
                        dataComponent={<ResolutionDiamond hoverable={false} />}
                      />
                    </VictoryPortal>
                  );
                }

                return (
                  <VictoryScatter
                    key={`res-${point.x}`}
                    data={[{ ...point, symbol: "diamond" }]}
                    style={{
                      data: {
                        fill: v.resolutionPoint.fill({ getThemeColor }),
                        stroke: () => palette.resolutionStroke,
                        strokeWidth: CHART_STROKE_WIDTH.resolutionLine,
                        strokeOpacity: 1,
                      },
                    }}
                    dataComponent={
                      <FanPoint
                        activePoint={null}
                        pointSize={v.resolutionPoint.size}
                        strokeWidth={v.resolutionPoint.strokeWidth}
                      />
                    }
                  />
                );
              })}

              {emptyPoints.map((point) => (
                <VictoryScatter
                  key={`empty-${point.x}`}
                  data={[{ ...point, symbol: "diamond" }]}
                  dataComponent={
                    <FanPoint
                      activePoint={effectiveActivePoint}
                      pointSize={v.resolutionPoint.size}
                      strokeWidth={v.resolutionPoint.strokeWidth}
                      unsuccessfullyResolved={point.unsuccessfullyResolved}
                      bgColor={v.resolutionPoint.fill({ getThemeColor })}
                      bottomPadding={bottomPadForPoints}
                      isClosed
                    />
                  }
                />
              ))}
            </VictoryChart>
          )}

          {!withTooltip && (
            <ForecastAvailabilityChartOverflow
              forecastAvailability={forecastAvailability}
              className="text-xs lg:text-sm"
              textClassName="!max-w-[300px]"
            />
          )}
          {withTooltip && isMobile && mobilePinnedOption && (
            <ChartFanTooltip
              x={Math.max(pinnedBarX, 1)}
              y={50}
              datum={{ xName: mobilePinnedOption.name }}
              options={tooltipOptions}
              chartHeight={height}
              hideCp={hideCP}
              forecastAvailability={forecastAvailability}
              skipOpacityHide
            />
          )}
        </div>
      )}
    </div>
  );
};

function adjustLabelsForDisplay(
  options: { name: string }[],
  chartWidth: number,
  theme: VictoryThemeDefinition
) {
  let charWidth: number;
  const tickLabelStyle = theme.axis?.style?.tickLabels;
  if (
    !Array.isArray(tickLabelStyle) &&
    typeof tickLabelStyle?.fontSize === "number"
  ) {
    charWidth = calculateCharWidth(tickLabelStyle.fontSize);
  } else {
    charWidth = calculateCharWidth(9);
  }

  return thinFanAxisLabels(
    options.map((o) => o.name),
    chartWidth,
    charWidth
  );
}

export default FanChart;
