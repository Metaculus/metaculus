"use client";

import { isNil, merge } from "lodash";
import { useTranslations } from "next-intl";
import React, {
  FC,
  memo,
  ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CursorCoordinatesPropType,
  LineSegment,
  PointProps,
  VictoryArea,
  VictoryAxis,
  VictoryChart,
  VictoryContainer,
  VictoryCursorContainer,
  VictoryLabel,
  VictoryLabelProps,
  VictoryPortal,
  VictoryScatter,
  VictoryStack,
  VictoryThemeDefinition,
} from "victory";

import { CHART_DASH } from "@/constants/chart_dash";
import { darkTheme, lightTheme } from "@/constants/chart_theme";
import { CHART_FONT_STYLE } from "@/constants/chart_typography";
import { METAC_COLORS } from "@/constants/colors";
import useAppTheme from "@/hooks/use_app_theme";
import useContainerSize from "@/hooks/use_container_size";
import usePrevious from "@/hooks/use_previous";
import { TickFormat, TimelineChartZoomOption } from "@/types/charts";
import { ChoiceItem } from "@/types/choices";
import { ForecastAvailability, Scaling } from "@/types/question";
import { AppTheme } from "@/types/theme";
import {
  getTickLabelFontSize,
  getAxisRightPadding,
  Y_AXIS_LABEL_ANCHOR_OFFSET,
  Y_AXIS_LABEL_RESERVED_PX,
} from "@/utils/charts/axis";
import { findPreviousTimestamp } from "@/utils/charts/cursor";
import { buildMultipleChoiceChartData } from "@/utils/charts/multiple_choice";
import { pickHighestContrastTextColor } from "@/utils/core/colors";
import { truncateLabel } from "@/utils/formatters/string";

import ChartContainer from "./primitives/chart_container";
import ChartCursorLabel from "./primitives/chart_cursor_label";
import SvgWrapper from "./primitives/svg_wrapper";
import XTickLabel from "./primitives/x_tick_label";
import YTickLabel from "./primitives/y_tick_label";
import ForecastAvailabilityChartOverflow from "../post_card/chart_overflow";

type Props = {
  timestamps: number[];
  actualCloseTime?: number | null;
  choiceItems: ChoiceItem[];
  defaultZoom?: TimelineChartZoomOption;
  withZoomPicker?: boolean;
  height?: number;
  yLabel?: string;
  hideCP?: boolean;
  onCursorChange?: (value: number, format: TickFormat) => void;
  onChartReady?: () => void;
  onCursorActiveChange?: (active: boolean) => void;
  attachRef?: (node: HTMLElement | null) => void;
  extraTheme?: VictoryThemeDefinition;
  scaling?: Scaling;
  isClosed?: boolean;
  aggregation?: boolean;
  openTime?: number | null;
  isEmbedded?: boolean;
  forecastAvailability?: ForecastAvailability;
  forFeedPage?: boolean;
  chartTitle?: ReactNode;
  headerLeft?: ReactNode;
  headerExtra?: ReactNode;
  animate?: object;
  leftPadding?: number;
};

const BOTTOM_PADDING = 20;

const MultipleChoiceChart: FC<Props> = ({
  timestamps,
  actualCloseTime,
  choiceItems,
  defaultZoom = TimelineChartZoomOption.All,
  withZoomPicker = false,
  height = 150,
  yLabel,
  hideCP,
  onCursorChange,
  onChartReady,
  onCursorActiveChange,
  attachRef,
  extraTheme,
  scaling,
  isClosed,
  aggregation,
  openTime,
  isEmbedded,
  forecastAvailability,
  forFeedPage,
  chartTitle,
  headerLeft,
  headerExtra,
  animate,
  leftPadding = 0,
}) => {
  const questionKey = useId();
  const t = useTranslations();
  const {
    ref: chartContainerRef,
    width: chartWidth,
    height: chartHeight,
  } = useContainerSize<HTMLDivElement>();
  const isEmptyDomain =
    !!forecastAvailability?.isEmpty || !!forecastAvailability?.cpRevealsOn;
  const { theme, getThemeColor } = useAppTheme();
  const isDarkTheme = theme === "dark";
  const chartTheme = isDarkTheme ? darkTheme : lightTheme;
  const actualTheme = extraTheme
    ? merge({}, chartTheme, extraTheme)
    : chartTheme;
  const tickLabelFontSize = getTickLabelFontSize(actualTheme);

  const defaultCursor = useMemo(
    () =>
      isClosed
        ? actualCloseTime
          ? actualCloseTime / 1000
          : timestamps[timestamps.length - 1]
        : Date.now() / 1000,
    [actualCloseTime, isClosed, timestamps]
  );
  const [isCursorActive, setIsCursorActive] = useState(false);

  const [zoom, setZoom] = useState<TimelineChartZoomOption>(defaultZoom);
  const hasUserForecasts = useMemo(
    () => choiceItems.some(({ userTimestamps }) => userTimestamps.length > 0),
    [choiceItems]
  );
  const { xScale, yScale, graphs, xDomain, yDomain, userScatters } = useMemo(
    () =>
      buildMultipleChoiceChartData({
        timestamps,
        choiceItems,
        width: chartWidth,
        height: chartHeight,
        zoom,
        scaling,
        actualCloseTime,
        aggregation,
        extraTheme,
        hideCP,
        isAggregationsEmpty: isEmptyDomain,
        openTime,
        forFeedPage,
      }),
    [
      timestamps,
      choiceItems,
      chartWidth,
      chartHeight,
      zoom,
      scaling,
      actualCloseTime,
      aggregation,
      extraTheme,
      hideCP,
      isEmptyDomain,
      openTime,
      forFeedPage,
    ]
  );

  const { rightPadding, MIN_RIGHT_PADDING } = useMemo(() => {
    return getAxisRightPadding(yScale, tickLabelFontSize as number, yLabel);
  }, [yScale, tickLabelFontSize, yLabel]);
  const maxRightPadding = useMemo(() => {
    return Math.max(rightPadding, MIN_RIGHT_PADDING);
  }, [rightPadding, MIN_RIGHT_PADDING]);

  const shouldDisplayChart = !!chartWidth;

  const prevWidth = usePrevious(chartWidth);
  useEffect(() => {
    if (!prevWidth && chartWidth && onChartReady) {
      onChartReady();
    }
  }, [onChartReady, prevWidth, chartWidth]);

  const CursorContainer = (
    <VictoryCursorContainer
      containerRef={attachRef}
      cursorDimension={"x"}
      defaultCursorValue={defaultCursor}
      style={{
        touchAction: "none",
      }}
      cursorLabelOffset={{
        x: 0,
        y: 0,
      }}
      cursorLabel={({ datum }: VictoryLabelProps) => {
        if (datum) {
          return datum.x === defaultCursor
            ? isClosed
              ? ""
              : t("now")
            : (xScale.cursorFormat?.(datum.x) ?? xScale.tickFormat(datum.x));
        }
      }}
      cursorComponent={
        <LineSegment
          style={
            isCursorActive
              ? {
                  stroke: getThemeColor(METAC_COLORS.gray["600"]),
                  strokeDasharray: CHART_DASH.cursor,
                }
              : {
                  stroke: "transparent",
                }
          }
        />
      }
      cursorLabelComponent={
        <ChartCursorLabel
          positionY={height - (isEmbedded ? 4 : 10)}
          isActive={isCursorActive}
        />
      }
      onCursorChange={(value: CursorCoordinatesPropType) => {
        if (typeof value === "number" && onCursorChange) {
          const lastTimestamp = timestamps[timestamps.length - 1];
          if (value === lastTimestamp) {
            onCursorChange(lastTimestamp, xScale.tickFormat);
            return;
          }

          const closestTimestamp = findPreviousTimestamp(timestamps, value);

          onCursorChange(closestTimestamp, xScale.tickFormat);
        }
      }}
    />
  );

  const topPadding = isEmbedded ? 0 : height < 150 ? 5 : 10;
  const BASE_BOTTOM_PADDING = 20;
  const EMBED_EXTRA_BOTTOM_PADDING = 6;

  const bottomPadding = isEmbedded
    ? BASE_BOTTOM_PADDING - EMBED_EXTRA_BOTTOM_PADDING
    : BASE_BOTTOM_PADDING;

  return (
    <div className="relative" ref={chartContainerRef}>
      <ChartContainer
        height={height}
        zoom={withZoomPicker ? zoom : undefined}
        onZoomChange={setZoom}
        chartTitle={chartTitle}
        headerLeft={headerLeft}
        headerExtra={headerExtra}
      >
        {shouldDisplayChart && (
          <VictoryChart
            width={chartWidth}
            height={height}
            theme={actualTheme}
            padding={{
              left: leftPadding,
              top: topPadding,
              right: maxRightPadding,
              bottom: bottomPadding,
            }}
            animate={animate}
            events={[
              {
                target: "parent",
                eventHandlers: {
                  onMouseOverCapture: () => {
                    if (!onCursorChange) return;
                    setIsCursorActive(true);
                    onCursorActiveChange?.(true);
                  },
                  onMouseOutCapture: () => {
                    if (!onCursorChange) return;
                    setIsCursorActive(false);
                    onCursorActiveChange?.(false);
                  },
                  onTouchStartCapture: () => {
                    if (!onCursorChange) return;
                    setIsCursorActive(true);
                    onCursorActiveChange?.(true);
                  },
                  onTouchEndCapture: () => {
                    if (!onCursorChange) return;
                    setIsCursorActive(false);
                    onCursorActiveChange?.(false);
                  },
                  onTouchCancelCapture: () => {
                    if (!onCursorChange) return;
                    setIsCursorActive(false);
                    onCursorActiveChange?.(false);
                  },
                },
              },
            ]}
            containerComponent={
              onCursorChange &&
              ((!hideCP && !forecastAvailability?.cpRevealsOn) ||
                hasUserForecasts) ? (
                CursorContainer
              ) : (
                <VictoryContainer
                  containerRef={attachRef}
                  style={{
                    pointerEvents: "auto",
                    userSelect: "auto",
                    touchAction: "auto",
                  }}
                />
              )
            }
            domain={{
              x: xDomain,
              y: yDomain,
            }}
          >
            {/* Add linear gradient for resolved area */}
            {graphs.map(({ choice, color, active, resolutionPoint }, index) =>
              active && !isNil(resolutionPoint) ? (
                <SvgWrapper key={`gradient-${index}-${choice}`}>
                  <linearGradient
                    id={`gradient-${index}-${questionKey}`}
                    gradientUnits="userSpaceOnUse"
                    x1="0"
                    y1="0"
                    x2={chartWidth}
                    y2="0"
                  >
                    <stop
                      offset="0.3"
                      stopColor={getThemeColor(color)}
                      stopOpacity={isDarkTheme ? 0.4 : 0.5}
                    />
                    <stop
                      offset="1"
                      stopColor={getThemeColor(color)}
                      stopOpacity={1}
                    />
                  </linearGradient>
                </SvgWrapper>
              ) : null
            )}

            {/* Y axis */}
            <VictoryAxis
              dependentAxis
              tickValues={yScale.ticks}
              tickFormat={yScale.tickFormat}
              tickLabelComponent={
                <YTickLabel
                  nudgeTop={isEmbedded ? 6 : 0}
                  nudgeBottom={isEmbedded ? 6 : 0}
                />
              }
              style={{
                ticks: {
                  stroke: "transparent",
                },
                axisLabel: {
                  ...CHART_FONT_STYLE.axisLabel,
                  fontSize: tickLabelFontSize,
                  fill: getThemeColor(METAC_COLORS.gray["500"]),
                },
                tickLabels: {
                  ...CHART_FONT_STYLE.tick,
                  // Right-align labels at the right margin, reserving space
                  // for the rotated yLabel when present.
                  padding:
                    maxRightPadding -
                    (yLabel ? Y_AXIS_LABEL_RESERVED_PX : 0) -
                    4,
                  textAnchor: "end",
                  fontSize: tickLabelFontSize,
                  fill: getThemeColor(METAC_COLORS.gray["700"]),
                },
                axis: {
                  stroke: "transparent",
                },
                grid:
                  isEmptyDomain || hideCP
                    ? {
                        stroke: getThemeColor(METAC_COLORS.gray["300"]),
                        strokeWidth: 1,
                        strokeDasharray: CHART_DASH.grid,
                      }
                    : {
                        stroke: "transparent",
                      },
              }}
              label={yLabel}
              orientation="right"
              axisLabelComponent={
                yLabel ? (
                  <VictoryLabel x={chartWidth - Y_AXIS_LABEL_ANCHOR_OFFSET} />
                ) : undefined
              }
            />
            <VictoryAxis
              tickValues={xScale.ticks}
              tickFormat={
                (hideCP && !hasUserForecasts) ||
                isCursorActive ||
                !!forecastAvailability?.isEmpty ||
                !!forecastAvailability?.cpRevealsOn
                  ? () => ""
                  : xScale.tickFormat
              }
              tickLabelComponent={
                <VictoryPortal>
                  <XTickLabel
                    chartWidth={chartWidth}
                    fontSize={tickLabelFontSize as number}
                    dx={isEmbedded ? 16 : 0}
                  />
                </VictoryPortal>
              }
              style={{
                ticks: {
                  stroke: "transparent",
                },
                axis: {
                  stroke: "transparent",
                },
                tickLabels: {
                  ...CHART_FONT_STYLE.tick,
                  fill: getThemeColor(METAC_COLORS.gray["700"]),
                },
              }}
            />

            {!hideCP && !isEmptyDomain && (
              <VictoryStack
                colorScale="qualitative"
                style={{
                  data: {
                    fill: "none",
                    backgroundColor: getThemeColor(METAC_COLORS.gray["200"]),
                  },
                }}
              >
                {graphs.map(
                  ({ line, choice, color, active, resolutionPoint }, index) => {
                    return active ? (
                      <VictoryArea
                        key={`multiple-choice-line-${index}-${choice}`}
                        data={line}
                        style={{
                          data: {
                            strokeWidth: 1,
                            stroke: getThemeColor(METAC_COLORS.gray["0"]),
                            fill: isNil(resolutionPoint)
                              ? getThemeColor(color)
                              : `url(#gradient-${index}-${questionKey})`,
                            fillOpacity: isNil(resolutionPoint)
                              ? isDarkTheme
                                ? 0.4
                                : 0.5
                              : 1,
                            strokeOpacity: 1,
                          },
                        }}
                        interpolation="stepAfter"
                      />
                    ) : null;
                  }
                )}
              </VictoryStack>
            )}
            {/* User predictions */}
            {userScatters.map((scatter, index) => (
              <VictoryScatter
                key={`multiple-choice-scatter-${index}`}
                data={[scatter]}
                dataComponent={<PredictionRectangle />}
                size={4}
              />
            ))}
            {/* Resolution chip */}
            {!isCursorActive &&
              graphs.map(
                ({ color, active, resolutionPoint, choice }, index) => {
                  if (!resolutionPoint || !active) return null;

                  return (
                    <VictoryScatter
                      key={`multiple-choice-resolution-${index}-${choice}`}
                      data={[
                        {
                          x: resolutionPoint?.x,
                          y: resolutionPoint?.y,
                          symbol: "diamond",
                          size: 4,
                        },
                      ]}
                      dataComponent={
                        <VictoryPortal>
                          <ResolutionChip
                            x={resolutionPoint?.x}
                            y={resolutionPoint?.y}
                            color={getThemeColor(color)}
                            chartHeight={height - BOTTOM_PADDING}
                            text={choice}
                            compact={isEmbedded || forFeedPage}
                          />
                        </VictoryPortal>
                      }
                    />
                  );
                }
              )}
          </VictoryChart>
        )}
      </ChartContainer>
      <ForecastAvailabilityChartOverflow
        forecastAvailability={forecastAvailability}
        className="pointer-events-none pl-0 text-xs lg:text-sm"
        textClassName="!max-w-[300px] pl-0 text-gray-700 dark:text-gray-700-dark"
      />
    </div>
  );
};

const ResolutionChip: FC<{
  x?: number | null;
  y?: number | null;
  datum?: { y?: number | null };
  chartHeight: number;
  compact?: boolean;
  text: string;
  color: string;
  scale?: {
    x: (x: number) => number;
    y: (y: number) => number;
  };
}> = (props) => {
  const TEXT_PADDING = 4;
  const RESOLUTION_TEXT_LIMIT = 24;
  const CHIP_HEIGHT = 16;
  const CHIP_FONT_SIZE = 12;
  const CHIP_LINE_WIDTH = 8;

  const { x, y, compact, datum, chartHeight, text, color, scale } = props;
  const adjustedText = compact
    ? truncateLabel(text, RESOLUTION_TEXT_LIMIT)
    : text;

  const { theme } = useAppTheme();
  const isDarkTheme = theme === AppTheme.Dark;

  const chipStrokeColor = isDarkTheme
    ? METAC_COLORS.purple["800"].dark
    : METAC_COLORS.gray["0"].DEFAULT;

  const chipTextColor = pickHighestContrastTextColor(color);
  const [textWidth, setTextWidth] = useState(0);
  const textRef = useRef<SVGTextElement>(null);

  useEffect(() => {
    if (textRef.current) {
      setTextWidth(textRef.current.getBBox().width + TEXT_PADDING);
    }
  }, [datum?.y]);

  if (isNil(x) || isNil(y) || isNil(scale)) {
    return null;
  }
  const desiredX =
    CHIP_LINE_WIDTH * 3 > textWidth
      ? scale.x(x) - textWidth / 2
      : scale.x(x) - textWidth + CHIP_LINE_WIDTH;

  const adjustedY = Math.min(
    chartHeight - CHIP_HEIGHT,
    scale.y(y) - CHIP_HEIGHT / 2
  );
  const isBottom = adjustedY === chartHeight - CHIP_HEIGHT;
  const adjustedTextY = isBottom ? adjustedY + CHIP_HEIGHT / 2 : scale.y(y);
  return (
    <g>
      <rect
        x={desiredX}
        y={adjustedY}
        width={textWidth}
        height={CHIP_HEIGHT}
        fill={color}
        stroke={chipStrokeColor}
        strokeWidth={1}
        rx={2}
        ry={2}
      />
      <text
        ref={textRef}
        x={desiredX + textWidth / 2}
        y={adjustedTextY}
        textAnchor="middle"
        dominantBaseline="middle"
        fill={chipTextColor}
        fontWeight="medium"
        fontSize={CHIP_FONT_SIZE}
      >
        {adjustedText}
      </text>
    </g>
  );
};

type PredictionRectangleProps = PointProps;
const PredictionRectangle: React.FC<PredictionRectangleProps> = (props) => {
  const { x, y, datum, size, scale } = props;
  const { y1, y2, color } = datum;
  const { getThemeColor } = useAppTheme();

  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof size !== "number" ||
    !scale
  ) {
    return null;
  }

  const y1Scaled = scale.y(y1);
  const y2Scaled = scale.y(y2);

  const height = Math.abs(y2Scaled - y1Scaled);

  return (
    <g>
      <rect
        x={x - size / 2}
        y={Math.min(y1Scaled, y2Scaled)}
        width={size}
        height={height}
        fill={getThemeColor(color)}
        strokeWidth={1}
        stroke={getThemeColor(METAC_COLORS.gray["200"])}
        fillOpacity={1}
      />
    </g>
  );
};

export default memo(MultipleChoiceChart);
