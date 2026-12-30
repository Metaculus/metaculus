"use client";
import { isNil, merge } from "lodash";
import { useLocale, useTranslations } from "next-intl";
import React, {
  FC,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CursorCoordinatesPropType,
  Tuple,
  VictoryArea,
  VictoryAxis,
  VictoryBar,
  VictoryChart,
  VictoryContainer,
  VictoryCursorContainer,
  VictoryLabel,
  VictoryLine,
  VictoryPortal,
  VictoryScatter,
  VictoryThemeDefinition,
} from "victory";

import { ResolutionRangeInfo } from "@/components/forecast_maker/resolution/resolution_range_note";
import { CHART_DASH } from "@/constants/chart_dash";
import { CHART_STROKE_WIDTH } from "@/constants/chart_stroke";
import { darkTheme, lightTheme } from "@/constants/chart_theme";
import { CHART_FONT_STYLE } from "@/constants/chart_typography";
import { METAC_COLORS } from "@/constants/colors";
import useAppTheme from "@/hooks/use_app_theme";
import useContainerSize from "@/hooks/use_container_size";
import {
  ContinuousAreaGraphType,
  ContinuousAreaHoverState,
  ContinuousAreaType,
  Line,
  ScaleDirection,
} from "@/types/charts";
import {
  GraphingQuestionProps,
  Question,
  QuestionType,
  QuestionWithForecasts,
  Scaling,
} from "@/types/question";
import { generateScale } from "@/utils/charts/axis";
import {
  getClosestXValue,
  getClosestYValue,
  interpolateYValue,
} from "@/utils/charts/helpers";
import { FEED_CHART_TARGET_POINTS, lttb } from "@/utils/charts/lttb";
import {
  addOobGutters,
  findQuartileOobBar,
  getOobBars,
  getOobSide,
  OOB_BAR_CENTER,
  OobBar,
} from "@/utils/charts/oob_bars";
import { getResolutionPoint } from "@/utils/charts/resolution";
import { isForecastActive } from "@/utils/forecasts/helpers";
import { getPredictionDisplayValue } from "@/utils/formatters/prediction";
import { formatResolution } from "@/utils/formatters/resolution";
import {
  cdfToPmf,
  computeQuartilesFromCDF,
  rescaleCdf,
  unscaleNominalLocation,
} from "@/utils/math";

import ChartValueBox from "./primitives/chart_value_box";
import LineCursorPoints from "./primitives/line_cursor_points";
import OobBars, { OOB_LABEL_LINE_HEIGHT } from "./primitives/oob_bars";
import ResolutionDiamond from "./primitives/resolution_diamond";
import ResolutionRangeBar from "./primitives/resolution_range_bar";

type ContinuousAreaColor = "orange" | "green" | "gray" | "purple";
const CHART_COLOR_MAP: Record<ContinuousAreaType, ContinuousAreaColor> = {
  community: "green",
  community_closed: "gray",
  community_resolved: "purple",
  user: "orange",
  user_previous: "orange",
  user_components: "orange",
};

export type ContinuousAreaGraphInput = Array<{
  pmf: number[];
  cdf: number[];
  componentCdfs?: number[][] | null;
  type: ContinuousAreaType;
}>;

const TOP_PADDING = 10;
const OOB_LABEL_MIN_HEIGHT = 80;
const HEADROOM_RATIO = 1.2;
const BOTTOM_PADDING = 20;
const HORIZONTAL_PADDING = 10;
const CURSOR_POINT_OFFSET = 5;
const CURSOR_CHART_EXTENSION = 10;

type Props = {
  question: Question | GraphingQuestionProps;
  data: ContinuousAreaGraphInput;
  graphType?: ContinuousAreaGraphType;
  height?: number;
  width?: number;
  extraTheme?: VictoryThemeDefinition;
  onCursorChange?: (value: ContinuousAreaHoverState | null) => void;
  hideCP?: boolean;
  hideLabels?: boolean;
  hideYAxis?: boolean;
  shortLabels?: boolean;
  alignChartTabs?: boolean;
  forceTickCount?: number; // is used on feed page
  variant?: "feed" | "question";
  withResolutionChip?: boolean;
  // draw a resolution scored as a range (see resolution_lower_bound) as a bar
  withResolutionRange?: boolean;
  withTodayLine?: boolean;
  globalScaling?: Scaling;
  colorOverride?: string;
  // Show a value chip at the top of the chart (instead of the cursor circle)
  // when the cursor is near a quartile line. Used by the group distributions view.
  cursorQuartileTooltip?: boolean;
  outlineUser?: boolean;
  centerOOBResolution?: boolean;
  animate?: object;
  onChartReady?: () => void;
};

const ContinuousAreaChart: FC<Props> = ({
  question,
  data,
  graphType = "pmf",
  height = 150,
  width = undefined,
  extraTheme,
  onCursorChange,
  hideCP,
  hideLabels = false,
  hideYAxis = false,
  shortLabels = false,
  alignChartTabs,
  forceTickCount,
  variant = "question",
  withResolutionChip = true,
  withResolutionRange = false,
  withTodayLine = true,
  globalScaling,
  colorOverride,
  cursorQuartileTooltip = false,
  outlineUser = false,
  centerOOBResolution = false,
  animate,
  onChartReady,
}) => {
  const locale = useLocale();
  const t = useTranslations();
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
  const [cursorEdge, setCursorEdge] = useState<number | null>(null);
  const [cursorX, setCursorX] = useState<number | null>(null);
  const { theme, getThemeColor } = useAppTheme();
  const chartTheme = theme === "dark" ? darkTheme : lightTheme;
  const actualTheme = extraTheme
    ? merge({}, chartTheme, extraTheme)
    : chartTheme;

  const discrete = question.type === QuestionType.Discrete;
  const showYAxis =
    graphType === "cdf" ||
    (question.type === QuestionType.Discrete && !hideYAxis);

  const hasUserData = useMemo(
    () => data.some((d) => d.type === "user"),
    [data]
  );

  const charts = useMemo(() => {
    const parsedData = hideCP
      ? [...data].filter((el) => el.type === "user")
      : data;

    const chartData: NumericPredictionGraph[] = [];
    for (const datum of parsedData) {
      const { pmf, cdf, componentCdfs } = datum;
      const useRescaled = globalScaling && !isNil(question.scaling.zero_point);
      const scaled = useRescaled
        ? (() => {
            const cdfRescaled = rescaleCdf(cdf, question.scaling, {
              ...question.scaling,
              zero_point: globalScaling.zero_point,
            });
            return { cdf: cdfRescaled, pmf: cdfToPmf(cdfRescaled) };
          })()
        : { cdf, pmf };

      chartData.push(
        generateNumericAreaGraph({
          ...scaled,
          graphType,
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
              graphType,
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
  }, [data, graphType, hideCP, question, globalScaling, variant]);

  const showOobLabels =
    !discrete &&
    graphType === "pmf" &&
    !hideLabels &&
    height >= OOB_LABEL_MIN_HEIGHT;
  const isOobLabeled = (type: ContinuousAreaType) =>
    showOobLabels && type !== "user_previous" && type !== "user_components";

  const paddingTop = (() => {
    if (graphType === "cdf" || discrete) return TOP_PADDING;
    // The headroom above the curve fits one label, more may have to be stacked
    const labelCount =
      question.open_lower_bound || question.open_upper_bound
        ? charts.filter((chart) => isOobLabeled(chart.type)).length
        : 0;
    return Math.max(0, labelCount - 1) * OOB_LABEL_LINE_HEIGHT;
  })();

  const { xDomain, tickDomain, yDomain } = useMemo<{
    xDomain: Tuple<number>;
    tickDomain: Tuple<number>;
    yDomain: Tuple<number>;
  }>(() => {
    if (question.type !== QuestionType.Discrete) {
      const tickDomain: Tuple<number> =
        globalScaling &&
        !isNil(globalScaling.range_min) &&
        !isNil(globalScaling.range_max)
          ? [
              unscaleNominalLocation(globalScaling.range_min, {
                ...question.scaling,
                zero_point: globalScaling.zero_point,
              }),
              unscaleNominalLocation(globalScaling.range_max, {
                ...question.scaling,
                zero_point: globalScaling.zero_point,
              }),
            ]
          : [0, 1];
      // The cdf gets gutters too, so that toggling to it doesn't shift the x axis
      const xDomain = addOobGutters(tickDomain, question, {
        isSharedDomain: !!globalScaling,
      });
      if (graphType === "cdf") {
        return {
          xDomain,
          tickDomain,
          yDomain: [0, 1],
        };
      }

      const maxValue = getMaxY(charts);
      return {
        xDomain,
        tickDomain,
        yDomain: [0, HEADROOM_RATIO * (maxValue <= 0 ? 1 : maxValue)],
      };
    }
    let xMin = Math.min(
      ...charts.map((chart) => 2 * (chart.graphLine.at(0)?.x ?? 0)),
      0
    );
    let xMax = Math.max(
      ...charts.map((chart) => 1 + 2 * ((chart.graphLine.at(-1)?.x ?? 1) - 1)),
      1
    );

    const N =
      question.inbound_outcome_count ??
      Math.max(1, (data.at(0)?.cdf?.length ?? 1) - 1);
    if (Number.isFinite(N) && N > 0) {
      const halfBin = 0.5 / N;
      if (question.resolution === "below_lower_bound")
        xMin = Math.min(xMin, -halfBin);
      if (question.resolution === "above_upper_bound")
        xMax = Math.max(xMax, 1 + halfBin);
    }
    const xDomain: Tuple<number> = [xMin, xMax];
    if (graphType === "cdf") {
      return { xDomain, tickDomain: xDomain, yDomain: [0, 1] };
    }

    const maxValue = getMaxY(charts);
    return {
      xDomain,
      tickDomain: xDomain,
      yDomain: [
        0,
        Math.min(1, HEADROOM_RATIO * (maxValue <= 0 ? 1 : maxValue)),
      ],
    };
  }, [data, charts, graphType, globalScaling, question]);

  const xScale = useMemo(
    () =>
      generateScale({
        displayType: question.type,
        axisLength: chartWidth,
        direction: ScaleDirection.Horizontal,
        domain: tickDomain,
        shortLabels,
        adjustLabels: true,
        question: question,
        forceTickCount,
        alwaysShowTicks: !isNil(forceTickCount),
      }),
    [chartWidth, question, tickDomain, shortLabels, forceTickCount]
  );
  const yScale = useMemo(
    () =>
      generateScale({
        displayType: QuestionType.Binary,
        axisLength: height - BOTTOM_PADDING - paddingTop,
        direction: ScaleDirection.Vertical,
        domain: yDomain,
        zoomedDomain: yDomain,
        adjustLabels: true,
      }),
    [height, yDomain, paddingTop]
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

  const toDiscreteBarCenter = useCallback(
    (norm: number): number => {
      const N =
        question.inbound_outcome_count ??
        Math.max(1, (data.at(0)?.cdf?.length ?? 1) - 1);
      if (!Number.isFinite(norm) || N <= 0) return norm;
      if (norm <= 0 || norm >= 1) return norm;
      const idx = Math.round(norm * (N - 1));
      return (idx + 0.5) / N;
    },
    [question.inbound_outcome_count, data]
  );

  const resX = useMemo(() => {
    if (!resolutionPoint || !Number.isFinite(resolutionPoint.y as number)) {
      return null;
    }
    return question.type === QuestionType.Discrete
      ? toDiscreteBarCenter(resolutionPoint.y as number)
      : (resolutionPoint.y as number);
  }, [resolutionPoint, question.type, toDiscreteBarCenter]);

  const forcedOobSide: "left" | "right" | null = useMemo(() => {
    if (question.resolution === "below_lower_bound") return "left";
    if (question.resolution === "above_upper_bound") return "right";
    return null;
  }, [question.resolution]);

  const resPlacement = useMemo<"in" | "left" | "right" | null>(() => {
    if (resX == null || !Number.isFinite(resX)) return null;
    if (forcedOobSide) return forcedOobSide;

    const baseMin = 0;
    const baseMax = 1;
    const EPS = 1e-9;

    if (resX < baseMin - EPS) return "left";
    if (resX > baseMax + EPS) return "right";
    return "in";
  }, [resX, forcedOobSide]);

  // unscaled [lower, upper] of a range resolution, if it's drawn
  const resolutionRange = useMemo<[number, number] | null>(() => {
    const lower = question.resolution_lower_bound;
    const upper = question.resolution_upper_bound;
    if (!withResolutionRange || !lower || !upper || resPlacement !== "in") {
      return null;
    }
    const toUnscaled = (bound: string) =>
      unscaleNominalLocation(
        question.type === QuestionType.Date
          ? new Date(bound).getTime() / 1000
          : Number(bound),
        question.scaling
      );
    const range: [number, number] = [toUnscaled(lower), toUnscaled(upper)];
    return range.every(Number.isFinite) ? range : null;
  }, [
    withResolutionRange,
    question.resolution_lower_bound,
    question.resolution_upper_bound,
    question.type,
    question.scaling,
    resPlacement,
  ]);

  const formattedResolution = formatResolution({
    resolution: question.resolution,
    questionType: question.type,
    locale,
    scaling: question.scaling,
    actual_resolve_time: null,
  });
  const horizontalPadding = useMemo(() => {
    if (alignChartTabs || showYAxis) {
      const labels = yScale.ticks.map((tick) => yScale.tickFormat(tick));
      const longestLabelLength = Math.max(
        ...labels.map((label) => label.length)
      );
      const longestLabelWidth = Math.max(5, longestLabelLength) * 5;

      return HORIZONTAL_PADDING + longestLabelWidth;
    }

    return HORIZONTAL_PADDING;
  }, [yScale, showYAxis, alignChartTabs]);

  // The gutters of the out of bounds bars double as padding for the y labels
  const [paddingLeft, paddingRight] = useMemo(() => {
    if (discrete) return [horizontalPadding, horizontalPadding];
    const range = tickDomain[1] - tickDomain[0];
    const rangeWidth = Math.max(0, chartWidth - 2 * horizontalPadding);
    return [tickDomain[0] - xDomain[0], xDomain[1] - tickDomain[1]].map(
      (gutter) =>
        Math.max(
          HORIZONTAL_PADDING,
          horizontalPadding - (gutter / range) * rangeWidth
        )
    ) as [number, number];
  }, [discrete, horizontalPadding, chartWidth, tickDomain, xDomain]);

  const getHoverState = useCallback(
    (x: number): ContinuousAreaHoverState => {
      const oobSide = discrete ? null : getOobSide(x);
      // The nearest bound, which the hovered bar or cdf edge stands for
      const hoverX = oobSide ? (oobSide === "lower" ? 0 : 1) : x;
      return charts.reduce<ContinuousAreaHoverState>(
        (acc, el) => {
          if (discrete) {
            acc.yData[el.type] = getClosestYValue(x, el.graphLine);
            acc.x = getClosestXValue(x, el.graphLine);
          } else if (el.graphType === "cdf") {
            acc.yData[el.type] = interpolateYValue(hoverX, el.graphLine);
          } else if (oobSide) {
            acc.yData[el.type] =
              el.oobBars.find((bar) => bar.side === oobSide)?.mass ?? 0;
          } else {
            acc.yData[el.type] = getClosestYValue(x, el.graphLine);
          }
          return acc;
        },
        {
          x: hoverX,
          isOutOfBounds: !!oobSide && graphType === "pmf",
          yData: {
            community: 0,
            user: 0,
            user_previous: 0,
            community_closed: 0,
            community_resolved: 0,
            user_components: 0,
          },
        }
      );
    },
    [charts, discrete, graphType]
  );

  const handleMouseLeave = useCallback(() => {
    onCursorChange?.(null);
    setCursorEdge(null);
    setCursorX(null);
  }, [onCursorChange]);

  const handleMouseMove = useCallback(
    (evt: MouseEvent) => {
      const svg = chartContainerRef.current?.firstChild as SVGElement;
      if (!svg) return;
      setCursorEdge(null);
      const bounds = svg.getBoundingClientRect();
      const chartLeft = bounds.left + paddingLeft;
      const chartRight = bounds.right - paddingRight;

      // Used to handle cursor display when hovering chart edges
      if (
        (evt.clientX >= chartLeft - CURSOR_CHART_EXTENSION &&
          evt.clientX <= chartLeft) ||
        (evt.clientX <= chartRight + CURSOR_CHART_EXTENSION &&
          evt.clientX >= chartRight)
      ) {
        const firstBucketLocation =
          question.type !== QuestionType.Discrete
            ? question.open_lower_bound
              ? OOB_BAR_CENTER.lower
              : 0
            : (question.open_lower_bound ? -0.5 : 0.5) /
              ((data.at(0)?.pmf.length || 200) - 2);
        const lastBucketLocation =
          question.type !== QuestionType.Discrete
            ? question.open_upper_bound
              ? OOB_BAR_CENTER.upper
              : 1
            : 1 +
              (question.open_upper_bound ? 0.5 : -0.5) /
                ((data.at(0)?.pmf.length || 200) - 2);

        let normalizedX: number | undefined;
        if (evt.clientX < chartLeft) {
          normalizedX = firstBucketLocation;
        } else if (evt.clientX > chartRight) {
          normalizedX = lastBucketLocation;
        }
        if (normalizedX !== undefined) {
          setCursorEdge(normalizedX);
          onCursorChange?.(getHoverState(normalizedX));
        }
      }
    },
    [
      getHoverState,
      onCursorChange,
      chartContainerRef,
      paddingLeft,
      paddingRight,
      data,
      question,
    ]
  );
  useEffect(() => {
    const svg = chartContainerRef.current?.firstChild as SVGElement;
    if (!svg) return;

    svg.addEventListener("mousemove", handleMouseMove);
    svg.addEventListener("mouseleave", handleMouseLeave);

    return () => {
      svg.removeEventListener("mousemove", handleMouseMove);
      svg.removeEventListener("mouseleave", handleMouseLeave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartContainerRef.current, handleMouseMove, handleMouseLeave]);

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

  // When enabled, snap a value chip to the nearest quartile line while the
  // cursor is close to it (used in the group distributions view). Replaces the
  // cursor circle at that moment.
  const quartileTooltip = useMemo(() => {
    if (!cursorQuartileTooltip || cursorX == null || discrete) return null;
    const displayChart = charts.find((c) => c.type !== "user_components");
    if (!displayChart) return null;
    // The bars are already labelled with their mass
    if (getOobSide(cursorX)) return null;
    const innerWidth = chartWidth - paddingLeft - paddingRight;
    if (innerWidth <= 0) return null;
    const threshold = (10 / innerWidth) * (xDomain[1] - xDomain[0]);
    let best: { x: number; y: number | null } | null = null;
    let bestIndex = -1;
    let bestDist = Infinity;
    // verticalLines order is [lower25, median, upper75].
    for (const [index, line] of displayChart.verticalLines.entries()) {
      if (getOobSide(line.x)) continue;
      const d = Math.abs(cursorX - line.x);
      if (d < bestDist) {
        bestDist = d;
        best = line;
        bestIndex = index;
      }
    }
    if (!best || bestDist > threshold) return null;
    const topLabel =
      bestIndex === 0
        ? t("quartileLabelP25")
        : bestIndex === 2
          ? t("quartileLabelP75")
          : t("quartileLabelMedian");
    return {
      // Anchor the chip where the curve meets the quartile line (i.e. where the
      // cursor circle would be).
      x: best.x,
      y: best.y ?? 0,
      topLabel,
      label: getPredictionDisplayValue(best.x, {
        questionType: question.type,
        scaling: question.scaling,
        actual_resolve_time: null,
      }),
    };
  }, [
    cursorQuartileTooltip,
    cursorX,
    discrete,
    charts,
    chartWidth,
    paddingLeft,
    paddingRight,
    xDomain,
    question.type,
    question.scaling,
    t,
  ]);
  const CursorContainer = (
    <VictoryCursorContainer
      cursorLabel={"label"}
      cursorLabelOffset={{ x: 0, y: 0 }}
      style={{
        strokeWidth: 0,
        touchAction: "pan-y",
      }}
      cursorLabelComponent={
        <LineCursorPoints
          chartData={charts
            .filter((chart) => chart.type !== "user_components")
            .map((chart) => ({
              line: chart.graphLine,
              color: (() => {
                if (colorOverride && chart.type !== "user") {
                  return colorOverride;
                }
                switch (chart.color) {
                  case "orange":
                    return getThemeColor(
                      METAC_COLORS.orange[chart.type === "user" ? "800" : "500"]
                    );
                  case "gray":
                    return getThemeColor(METAC_COLORS.gray["500"]);
                  case "purple":
                    return getThemeColor(METAC_COLORS.purple["700"]);
                  default:
                    return getThemeColor(METAC_COLORS.olive["700"]);
                }
              })(),
              type: chart.type,
              graphType: chart.graphType,
              oobBars: chart.oobBars,
            }))}
          yDomain={yDomain}
          xDomain={xDomain}
          chartWidth={chartWidth}
          chartHeight={height}
          barWidth={barWidth}
          paddingTop={paddingTop}
          paddingBottom={BOTTOM_PADDING}
          paddingLeft={paddingLeft}
          paddingRight={paddingRight}
          discrete={discrete}
          suppress={!!quartileTooltip}
        />
      }
      onCursorChange={(value: CursorCoordinatesPropType | null) => {
        const x = typeof value === "number" ? value : value?.x;

        if (isNil(x)) {
          onCursorChange?.(null);
          if (cursorQuartileTooltip) setCursorX(null);
          return;
        }
        if (cursorQuartileTooltip) setCursorX(x);

        onCursorChange?.(getHoverState(x));
      }}
    />
  );
  const todayLabelPosition = useMemo(() => {
    const today = getTodayLocation(question.scaling);
    const visibleChartLength = chartWidth - paddingLeft - paddingRight;
    const x =
      paddingLeft +
      (visibleChartLength * (today - xDomain[0])) / (xDomain[1] - xDomain[0]);
    return x > visibleChartLength ? null : { x, y: 0 };
  }, [chartWidth, paddingLeft, paddingRight, question.scaling, xDomain]);
  const todayLocation = getTodayLocation(question.scaling);
  const isTodayVisible =
    withTodayLine &&
    question.type === QuestionType.Date &&
    todayLocation >= tickDomain[0] &&
    todayLocation <= tickDomain[1];

  const oobResolutionX = (() => {
    const isLower = resPlacement === "left";
    if (discrete) return isLower ? xDomain[0] : xDomain[1];
    return isLower
      ? Math.max(OOB_BAR_CENTER.lower, xDomain[0])
      : Math.min(OOB_BAR_CENTER.upper, xDomain[1]);
  })();

  const getFillColor = (chart: NumericPredictionGraph) => {
    if (colorOverride && chart.type !== "user") {
      return colorOverride;
    }
    if (extraTheme?.area?.style?.data?.fill) {
      return extraTheme.area.style.data.fill;
    }
    switch (chart.color) {
      case "orange":
        return getThemeColor(
          METAC_COLORS.orange[chart.type === "user" ? "500" : "400"]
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
  };

  const getLineColor = (chart: NumericPredictionGraph) => {
    if (colorOverride && chart.type !== "user") {
      return colorOverride;
    }
    if (extraTheme?.line?.style?.data?.stroke) {
      return extraTheme?.line?.style?.data?.stroke;
    }
    switch (chart.color) {
      case "orange":
        return getThemeColor(
          METAC_COLORS.orange[
            chart.type === "user"
              ? "500"
              : chart.type === "user_components"
                ? "500"
                : "200"
          ]
        );
      case "green":
        return getThemeColor(METAC_COLORS.olive["500"]);
      case "gray":
        return getThemeColor(METAC_COLORS.gray["500"]);
      case "purple":
        return getThemeColor(METAC_COLORS.purple["700"]);
      default:
        return undefined;
    }
  };

  const getOobLabelColor = (chart: NumericPredictionGraph) => {
    if (!isOobLabeled(chart.type)) return undefined;
    if (colorOverride && chart.type !== "user") return colorOverride;
    switch (chart.color) {
      case "orange":
        return getThemeColor(METAC_COLORS.orange["700"]);
      case "green":
        return getThemeColor(METAC_COLORS.olive["800"]);
      case "purple":
        return getThemeColor(METAC_COLORS.purple["700"]);
      default:
        return getThemeColor(METAC_COLORS.gray["700"]);
    }
  };

  const oobBarsSeries = charts
    .filter((chart) => chart.type !== "user_components")
    .map((chart) => {
      const outlined = outlineUser && chart.type === "user";
      return {
        bars: chart.oobBars,
        fill: getFillColor(chart) as string | undefined,
        fillOpacity: outlined ? 0 : chart.type === "user_previous" ? 0.1 : 0.3,
        stroke: getLineColor(chart) as string | undefined,
        strokeDasharray:
          chart.type === "user_previous" ? CHART_DASH.quartile : undefined,
        outlined,
        labelColor: getOobLabelColor(chart),
      };
    });

  return (
    <div ref={chartContainerRef} className="h-full w-full" style={{ height }}>
      {!!chartWidth && (
        <VictoryChart
          width={chartWidth}
          height={height}
          theme={actualTheme}
          padding={{
            top: paddingTop,
            left: paddingLeft,
            bottom: BOTTOM_PADDING,
            right: paddingRight,
          }}
          domain={{ x: xDomain, y: yDomain }}
          animate={animate}
          containerComponent={
            onCursorChange ? (
              CursorContainer
            ) : (
              <VictoryContainer
                style={{
                  pointerEvents: "auto",
                  userSelect: "auto",
                  touchAction: "auto",
                }}
              />
            )
          }
        >
          {charts
            .filter((chart) => chart.type !== "user_components")
            .map((chart, index) => {
              if (!discrete) {
                return (
                  <VictoryArea
                    key={`area-${index}`}
                    data={chart.graphLine}
                    style={{
                      data: {
                        fill: getFillColor(chart),
                        opacity:
                          outlineUser && chart.type === "user"
                            ? 0
                            : chart.type === "user_previous"
                              ? 0.1
                              : 0.3,
                      },
                    }}
                  />
                );
              }
              return (
                <VictoryBar
                  key={`bar-${index}`}
                  data={chart.graphLine}
                  style={{
                    data: {
                      fill: getFillColor(chart),
                      opacity: chart.type === "user_previous" ? 0.1 : 0.3,
                    },
                  }}
                  barWidth={barWidth}
                />
              );
            })}
          {!discrete
            ? charts.map((chart, index) => (
                <VictoryLine
                  key={`line-${index}`}
                  data={chart.graphLine}
                  style={{
                    data: {
                      stroke: getLineColor(chart),
                      strokeDasharray:
                        chart.type === "user_previous"
                          ? CHART_DASH.quartile
                          : undefined,
                    },
                  }}
                />
              ))
            : null}
          {oobBarsSeries.some(({ bars }) => bars.length > 0) && (
            <VictoryScatter
              data={[{ x: 0, y: 0 }]}
              dataComponent={
                <OobBars series={oobBarsSeries} chartWidth={chartWidth} />
              }
            />
          )}
          {showYAxis && (
            // Prevent Y axis being cut off in edge cases
            <VictoryPortal>
              <VictoryAxis
                dependentAxis
                orientation="right"
                style={{
                  tickLabels: {
                    ...CHART_FONT_STYLE.tick,
                    // Right-align labels flush to the right margin.
                    padding: Math.max(horizontalPadding - 4, 2),
                    textAnchor: "end",
                    fill: getThemeColor(METAC_COLORS.gray["700"]),
                  },
                  ticks: { stroke: "transparent" },
                  axis: {
                    stroke: getThemeColor(METAC_COLORS.gray["300"]),
                    strokeWidth: 1,
                  },
                }}
                tickValues={yScale.ticks}
                tickFormat={yScale.tickFormat}
                axisValue={tickDomain[1]}
              />
            </VictoryPortal>
          )}
          <VictoryAxis
            tickValues={xScale.ticks}
            tickFormat={
              hideLabels || (hideCP && !hasUserData)
                ? () => ""
                : xScale.tickFormat
            }
            style={{
              ticks: {
                strokeWidth: 1,
                stroke: "transparent",
              },
              axis: {
                strokeWidth: 0,
              },
              tickLabels: {
                ...CHART_FONT_STYLE.tick,
                fill: getThemeColor(METAC_COLORS.gray["700"]),
                textAnchor: ({ index, ticks }) =>
                  // We want first and last labels be aligned against area boundaries
                  // except for discrete questions, whose first and last ticks are not
                  // at the edges of the chart
                  index === 0 && question.type !== QuestionType.Discrete
                    ? "start"
                    : index === ticks.length - 1 &&
                        question.type !== QuestionType.Discrete
                      ? "end"
                      : "middle",
              },
            }}
          />
          {/* Horizontal line */}
          {charts.map((chart, index) => (
            <VictoryLine
              key={`line-${index}`}
              data={[
                { x: 0, y: 0 },
                { x: 1, y: 0 },
              ]}
              style={{
                data: {
                  stroke: (() => {
                    // The x-axis baseline stays grayscale in the distributions
                    // view (colorOverride) regardless of subquestion color/state.
                    if (colorOverride) {
                      return getThemeColor(METAC_COLORS.gray["400"]);
                    }
                    switch (chart.color) {
                      case "orange":
                        return getThemeColor(METAC_COLORS.orange["800"]);
                      case "gray":
                        return getThemeColor(METAC_COLORS.gray["500"]);
                      case "purple":
                        return getThemeColor(METAC_COLORS.purple["700"]);
                      default:
                        return undefined;
                    }
                  })(),
                },
              }}
            />
          ))}
          {/* Left/Right borders at bounds — only meaningful on a shared (global)
              scale. Gated on globalScaling so standalone charts (prediction
              inputs, single distributions) don't render an asymmetric edge line. */}
          {globalScaling &&
            (question.scaling.range_min ?? 1) <=
              (globalScaling.range_min ?? 0) && (
              <VictoryLine
                data={[
                  { x: 0, y: yDomain[0] },
                  { x: 0, y: yDomain[1] * 0.9 },
                ]}
                style={{
                  data: {
                    stroke: getThemeColor(METAC_COLORS.gray["500"]),
                    strokeWidth: 0.5,
                  },
                }}
              />
            )}
          {globalScaling &&
            (question.scaling.range_max ?? 0) >=
              (globalScaling.range_max ?? 1) && (
              <VictoryLine
                data={[
                  { x: 1, y: yDomain[0] },
                  { x: 1, y: yDomain[1] * 0.9 },
                ]}
                style={{
                  data: {
                    stroke: getThemeColor(METAC_COLORS.gray["500"]),
                    strokeWidth: 0.5,
                  },
                }}
              />
            )}
          {charts.map((chart, k) =>
            chart.verticalLines.map((line, index) => {
              // Quartiles held by an out of bounds bar have no location to mark
              if (!discrete && getOobSide(line.x)) return null;
              // The quartile line under the cursor becomes solid and thicker.
              const isActiveQuartile =
                !!quartileTooltip && quartileTooltip.x === line.x;
              return (
                <VictoryLine
                  key={`${k}-${index}`}
                  data={[
                    { x: line.x, y: 0 },
                    { x: line.x, y: line.y },
                  ]}
                  style={{
                    data: {
                      stroke: (() => {
                        if (colorOverride && chart.type !== "user") {
                          return colorOverride;
                        }
                        switch (chart.color) {
                          case "orange":
                            return getThemeColor(METAC_COLORS.orange["700"]);
                          case "gray":
                            return getThemeColor(METAC_COLORS.gray["500"]);
                          case "purple":
                            return getThemeColor(METAC_COLORS.purple["700"]);
                          default:
                            return undefined;
                        }
                      })(),
                      strokeDasharray: isActiveQuartile
                        ? undefined
                        : CHART_DASH.quartile,
                      strokeWidth: isActiveQuartile ? 2 : undefined,
                    },
                  }}
                />
              );
            })
          )}

          {/* Today's date dot for date questions */}
          {isTodayVisible && (
            <VictoryScatter
              data={[
                {
                  x: getTodayLocation(question.scaling),
                  y: yDomain[0], // Bottom of the chart
                  symbol: "circle",
                  size: 3,
                },
              ]}
              style={{
                data: {
                  fill: getThemeColor(METAC_COLORS.blue["700"]),
                  stroke: "none",
                },
              }}
            />
          )}

          {isTodayVisible && todayLabelPosition && (
            <VictoryPortal>
              <VictoryLabel
                x={todayLabelPosition.x}
                y={height - BOTTOM_PADDING - 12} // Position above the dot
                text="Today"
                style={{
                  ...CHART_FONT_STYLE.tooltip,
                  fill: getThemeColor(METAC_COLORS.blue["700"]),
                }}
                textAnchor="middle"
              />
            </VictoryPortal>
          )}

          {/* Resolution range, under the resolution point */}
          {resolutionRange && (
            <VictoryScatter
              data={[
                { x: resolutionRange[0], xUpper: resolutionRange[1], y: 0 },
              ]}
              dataComponent={<ResolutionRangeBar />}
            />
          )}
          {/* Resolution point */}
          {resX != null && resPlacement === "in" && (
            <VictoryScatter
              data={[
                {
                  x: resX,
                  y: 0,
                  symbol: "diamond",
                  size: 4,
                },
              ]}
              style={{
                data: {
                  stroke: getThemeColor(METAC_COLORS.purple["800"]),
                  fill: getThemeColor(METAC_COLORS.gray["200"]),
                  strokeWidth: CHART_STROKE_WIDTH.resolutionDiamond,
                },
              }}
            />
          )}
          {/* Resolution chip */}
          {resX != null &&
            resPlacement === "in" &&
            withResolutionChip &&
            [
              QuestionType.Numeric,
              QuestionType.Discrete,
              QuestionType.Date,
            ].includes(question.type) && (
              <VictoryScatter
                data={[
                  {
                    x: resX,
                    y: 0,
                    symbol: "diamond",
                    size: 4,
                  },
                ]}
                dataComponent={
                  <VictoryPortal>
                    <ChartValueBox
                      rightPadding={0}
                      chartWidth={chartWidth}
                      isCursorActive={false}
                      isDistributionChip
                      colorOverride={METAC_COLORS.purple["800"]}
                      resolution={formattedResolution}
                      info={
                        resolutionRange ? (
                          <ResolutionRangeInfo iconClassName="block size-2.5 text-gray-0 dark:text-gray-0-dark" />
                        ) : undefined
                      }
                    />
                  </VictoryPortal>
                }
              />
            )}

          {/* Resolution chip for out of bounds resolution */}
          {resX != null &&
            resPlacement !== "in" &&
            withResolutionChip &&
            [
              QuestionType.Numeric,
              QuestionType.Discrete,
              QuestionType.Date,
            ].includes(question.type) && (
              <VictoryScatter
                data={[
                  {
                    x: oobResolutionX,
                    y: centerOOBResolution ? Math.max(...yDomain) / 2 : 0,
                    placement: resPlacement,
                  },
                ]}
                dataComponent={
                  <VictoryPortal>
                    <ChartValueBox
                      rightPadding={0}
                      chartWidth={chartWidth}
                      isCursorActive={false}
                      isDistributionChip
                      colorOverride={METAC_COLORS.purple["800"]}
                      resolution={formattedResolution}
                      textAlignToSide={centerOOBResolution}
                    />
                  </VictoryPortal>
                }
              />
            )}

          {resX != null && resPlacement && resPlacement !== "in" && (
            <VictoryPortal>
              <VictoryScatter
                data={[
                  {
                    x: oobResolutionX,
                    y: centerOOBResolution ? Math.max(...yDomain) / 2 : 0,
                    placement: resPlacement,
                    primary: METAC_COLORS.purple["800"],
                    secondary: METAC_COLORS.purple["500"],
                  },
                ]}
                dataComponent={<ResolutionDiamond hoverable={false} />}
              />
            </VictoryPortal>
          )}

          {/* Manually render cursor component when cursor is on edge */}
          {!isNil(cursorEdge) && (
            <LineCursorPoints
              chartWidth={chartWidth}
              x={
                cursorEdge < 0.5
                  ? paddingLeft + CURSOR_POINT_OFFSET
                  : chartWidth - paddingRight + CURSOR_POINT_OFFSET
              }
              datum={{
                x: cursorEdge,
                y: 0,
              }}
              chartData={charts
                .filter((chart) => chart.type !== "user_components")
                .map((chart) => ({
                  line: chart.graphLine,
                  color: (() => {
                    if (colorOverride && chart.type !== "user") {
                      return colorOverride;
                    }
                    switch (chart.color) {
                      case "orange":
                        return getThemeColor(
                          METAC_COLORS.orange[
                            chart.type === "user" ? "800" : "500"
                          ]
                        );
                      case "gray":
                        return getThemeColor(METAC_COLORS.gray["500"]);
                      case "purple":
                        return getThemeColor(METAC_COLORS.purple["700"]);
                      default:
                        return getThemeColor(METAC_COLORS.olive["700"]);
                    }
                  })(),
                  type: chart.type,
                  graphType: chart.graphType,
                  oobBars: chart.oobBars,
                }))}
              chartHeight={height}
              yDomain={yDomain}
              xDomain={xDomain}
              paddingBottom={BOTTOM_PADDING}
              paddingTop={paddingTop}
              paddingLeft={paddingLeft}
              paddingRight={paddingRight}
              discrete={discrete}
              barWidth={barWidth}
            />
          )}

          {/* Value chip snapped to the nearest quartile line on hover */}
          {quartileTooltip && (
            <VictoryScatter
              data={[{ x: quartileTooltip.x, y: quartileTooltip.y }]}
              dataComponent={
                <VictoryPortal>
                  <ChartValueBox
                    isCursorActive
                    chartWidth={chartWidth}
                    rightPadding={paddingRight}
                    colorOverride={colorOverride}
                    getCursorValue={() => quartileTooltip.label}
                    topLabel={quartileTooltip.topLabel}
                  />
                </VictoryPortal>
              }
            />
          )}
        </VictoryChart>
      )}
    </div>
  );
};

type NumericPredictionGraph = {
  graphLine: Line;
  verticalLines: Line;
  color: ContinuousAreaColor;
  type: ContinuousAreaType;
  graphType: ContinuousAreaGraphType;
  oobBars: OobBar[];
  maxY: number;
};

function getMaxY(charts: NumericPredictionGraph[]): number {
  return Math.max(
    ...charts
      .filter((chart) => chart.type !== "user_components")
      .map((chart) => chart.maxY)
  );
}

function getTodayLocation(scaling: Scaling): number {
  return unscaleNominalLocation(Math.floor(Date.now() / 1000), scaling);
}

function generateNumericAreaGraph(data: {
  pmf: number[];
  cdf: number[];
  graphType: ContinuousAreaGraphType;
  type: ContinuousAreaType;
  question: Question | GraphingQuestionProps;
}): NumericPredictionGraph {
  const { pmf, cdf, graphType, type, question } = data;
  const isDiscrete = question.type === QuestionType.Discrete;
  const oobBars = graphType === "pmf" ? getOobBars(pmf, question) : [];
  const maxY = Math.max(
    ...(isDiscrete ? pmf : pmf.slice(1, -1)),
    ...oobBars.map((bar) => bar.height)
  );

  const graph: Line = [];
  if (question.type === QuestionType.Discrete) {
    if (graphType === "cdf") {
      if (question.open_lower_bound) {
        graph.push({
          x: -0.5 / (cdf.length - 1),
          y: cdf.at(0) ?? 0,
        });
      }
      cdf.slice(1).forEach((value, index) => {
        graph.push({ x: (index + 0.5) / (cdf.length - 1), y: value });
      });
      if (question.open_upper_bound) {
        graph.push({
          x: (cdf.length - 0.5) / (cdf.length - 1),
          y: 1,
        });
      }
    } else {
      if (question.open_lower_bound) {
        graph.push({ x: -0.5 / (cdf.length - 1), y: pmf.at(0) ?? 0 });
      }
      pmf.slice(1, -1).forEach((value, index) => {
        graph.push({ x: (index + 0.5) / (cdf.length - 1), y: value });
      });
      if (question.open_upper_bound) {
        graph.push({
          x: (cdf.length - 0.5) / (cdf.length - 1),
          y: pmf.at(-1) ?? 0,
        });
      }
    }
  } else {
    if (graphType === "cdf") {
      cdf.forEach((value, index) => {
        if (index === 0) {
          // extend to the left edge so the area fills the full width
          graph.push({ x: -1e-10, y: value });
          return;
        }
        if (index === cdf.length - 1) {
          // extend to the right edge so the area fills the full width
          graph.push({ x: 1 + 1e-10, y: value });
          return;
        }
        graph.push({ x: (index - 0.5) / (cdf.length - 1), y: value });
      });
    } else {
      pmf.forEach((value, index) => {
        if (index === 0) {
          // add a point at the beginning to extend pmf to the edge
          graph.push({ x: -1e-10, y: pmf[1] ?? null });
          return;
        }
        if (index === pmf.length - 1) {
          // add a point at the end to extend pmf to the edge
          graph.push({ x: 1 + 1e-10, y: pmf[pmf.length - 2] ?? null });
          return;
        }
        graph.push({ x: (index - 0.5) / (pmf.length - 2), y: value });
      });
    }
  }

  if (type === "user_components") {
    return {
      graphLine: graph,
      verticalLines: [],
      color: CHART_COLOR_MAP[type],
      type,
      graphType,
      oobBars,
      maxY,
    };
  }

  const verticalLines: Line = [];
  const quantiles = computeQuartilesFromCDF(cdf);
  if (question.type !== QuestionType.Discrete) {
    for (const x of [quantiles.lower25, quantiles.median, quantiles.upper75]) {
      const oobBar = findQuartileOobBar(x, oobBars);
      verticalLines.push(
        oobBar
          ? { x: OOB_BAR_CENTER[oobBar.side], y: oobBar.height }
          : { x, y: interpolateYValue(x, graph) }
      );
    }
  } else {
    // Discrete case uses a bar chart, so has to snap to y values
    verticalLines.push(
      {
        x: quantiles.lower25,
        y: getClosestYValue(quantiles.lower25, graph),
      },
      {
        x: quantiles.median,
        y: getClosestYValue(quantiles.median, graph),
      },
      {
        x: quantiles.upper75,
        y: getClosestYValue(quantiles.upper75, graph),
      }
    );
  }

  return {
    graphLine: graph,
    verticalLines,
    color: CHART_COLOR_MAP[type],
    type,
    graphType,
    oobBars,
    maxY,
  };
}

export function getContinuousAreaChartData({
  question,
  userForecastOverride,
  isClosed,
  isResolved,
}: {
  question: QuestionWithForecasts;
  userForecastOverride?: {
    cdf: number[];
    pmf: number[];
  };
  isClosed?: boolean;
  isResolved?: boolean;
}): ContinuousAreaGraphInput {
  if (
    question.type !== QuestionType.Numeric &&
    question.type !== QuestionType.Discrete &&
    question.type !== QuestionType.Date
  ) {
    return [];
  }

  const chartData: ContinuousAreaGraphInput = [];

  const latest =
    question.aggregations[question.default_aggregation_method].latest;
  const userForecast = question.my_forecasts?.latest;

  if (latest && isForecastActive(latest)) {
    const type: ContinuousAreaType = isResolved
      ? "community_resolved"
      : isClosed
        ? "community_closed"
        : "community";
    chartData.push({
      pmf: cdfToPmf(latest.forecast_values),
      cdf: latest.forecast_values,
      type,
    });
  }

  if (userForecastOverride) {
    chartData.push({
      pmf: userForecastOverride.pmf,
      cdf: userForecastOverride.cdf,
      type: "user" as ContinuousAreaType,
    });
  } else if (!!userForecast && isForecastActive(userForecast)) {
    chartData.push({
      pmf: cdfToPmf(userForecast.forecast_values),
      cdf: userForecast.forecast_values,
      type: "user" as ContinuousAreaType,
    });
  }

  return chartData;
}

export default React.memo(ContinuousAreaChart);
