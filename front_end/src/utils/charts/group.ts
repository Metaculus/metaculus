import { isNil } from "lodash";
import { DomainTuple, Tuple, VictoryThemeDefinition } from "victory";

import {
  Area,
  BaseChartData,
  Line,
  ScaleDirection,
  TimelineChartZoomOption,
  TimelineYDomainOptions,
  resolveTimelineYDomainOptions,
} from "@/types/charts";
import { ChoiceItem } from "@/types/choices";
import { QuestionType, Scaling } from "@/types/question";
import { ThemeColor } from "@/types/theme";
import {
  generateNumericXDomain,
  generateScale,
  generateTimeSeriesYDomain,
  generateTimestampXScale,
  getTickLabelFontSize,
  restrictScaleTicksToDomain,
  widenDomainToTicks,
} from "@/utils/charts/axis";
import { getResolutionPoint } from "@/utils/charts/resolution";
import {
  reduceStepAreaSegments,
  reduceStepLineSegments,
} from "@/utils/charts/step_reducer";
import { scaleInternalLocation, unscaleNominalLocation } from "@/utils/math";

// Data for GroupChart, kept free of React so OG images can draw the same
// timeline on the server.

export type ChoiceGraph = {
  line: Line;
  area?: Area;
  scatter?: Line;
  resolutionPoint?: {
    x?: number;
    y: number;
    text?: string;
    x1?: number;
    y1?: number;
    placement?: "in" | "below" | "above";
  };
  choice: string;
  color: ThemeColor;
  active: boolean;
  highlighted: boolean;
  isClosed?: boolean;
};
export type GroupChartData = BaseChartData & {
  graphs: ChoiceGraph[];
  xDomain: DomainTuple;
  yDomain: DomainTuple;
};

export function buildGroupChartData({
  height,
  width,
  choiceItems,
  timestamps,
  actualCloseTime,
  zoom,
  questionType,
  scaling,
  aggregation,
  extraTheme,
  hideCP,
  isAggregationsEmpty,
  openTime,
  forFeedPage,
  isEmbedded,
  yDomainOptions,
  binaryYZoom,
  minYSpan,
}: {
  timestamps: number[];
  actualCloseTime?: number | null;
  choiceItems: ChoiceItem[];
  width: number;
  height: number;
  zoom: TimelineChartZoomOption;
  questionType: QuestionType;
  scaling?: Scaling;
  aggregation?: boolean;
  extraTheme?: VictoryThemeDefinition;
  hideCP?: boolean;
  isAggregationsEmpty?: boolean;
  openTime?: number | null;
  forFeedPage?: boolean;
  isEmbedded?: boolean;
  yDomainOptions?: TimelineYDomainOptions;
  binaryYZoom?: boolean;
  minYSpan?: number;
}): GroupChartData {
  const closeTimes = choiceItems
    .map(({ closeTime }) => closeTime)
    .filter((t): t is number => !isNil(t));
  const latestTimestamp = !isNil(actualCloseTime)
    ? Math.min(actualCloseTime / 1000, Date.now() / 1000)
    : !!closeTimes.length && closeTimes.length === choiceItems.length
      ? Math.min(
          Math.max(...closeTimes.map((t) => t / 1000)),
          Date.now() / 1000
        )
      : Date.now() / 1000;

  const graphs: ChoiceGraph[] = choiceItems.map(
    ({
      choice,
      aggregationTimestamps,
      aggregationValues,
      aggregationMinValues,
      aggregationMaxValues,
      userTimestamps,
      userValues,
      userMaxValues,
      userMinValues,
      color,
      active,
      highlighted,
      closeTime,
      resolution,
      scaling: choiceScaling,
    }) => {
      const rescale = (val: number) => {
        if (scaling && choiceScaling) {
          return unscaleNominalLocation(
            scaleInternalLocation(val, choiceScaling),
            scaling
          );
        }
        return val;
      };

      const scatter: Line = [];
      const line: Line = [];
      const area: Area = [];

      userTimestamps.forEach((timestamp, timestampIndex) => {
        const userValue = userValues[timestampIndex];
        const userMaxValue = !isNil(userMaxValues)
          ? userMaxValues[timestampIndex]
          : null;
        const userMinValue = !isNil(userMinValues)
          ? userMinValues[timestampIndex]
          : null;
        // build user scatter points
        if (
          !scatter.length ||
          !isNil(userValue) ||
          isNil(scatter[scatter.length - 1]?.y)
        ) {
          // we are either starting or have a real value or previous value is null
          scatter.push({
            x: timestamp,
            y: !isNil(userValue) ? rescale(userValue) : null,
            y1: !isNil(userMinValue) ? rescale(userMinValue) : null,
            y2: !isNil(userMaxValue) ? rescale(userMaxValue) : null,
            symbol: "circle",
          });
        } else {
          // we have a null value while previous was real
          const lastScatterItem = scatter.at(-1);
          if (!isNil(lastScatterItem)) {
            scatter.push({
              x: timestamp,
              y: lastScatterItem.y,
              y1: lastScatterItem.y1,
              y2: lastScatterItem.y2,
              symbol: "x",
            });
          }

          scatter.push({
            x: timestamp,
            y: null,
            y1: null,
            y2: null,
            symbol: "circle",
          });
        }
      });
      if (!hideCP) {
        aggregationTimestamps.forEach((timestamp, timestampIndex) => {
          const aggregationValue = aggregationValues[timestampIndex];
          const aggregationMinValue = aggregationMinValues[timestampIndex];
          const aggregationMaxValue = aggregationMaxValues[timestampIndex];
          // build line and area (CP data)
          if (
            !line.length ||
            !isNil(aggregationValue) ||
            isNil(line[line.length - 1]?.y)
          ) {
            // we are either starting or have a real value or previous value is null
            line.push({
              x: timestamp,
              y: !isNil(aggregationValue) ? rescale(aggregationValue) : null,
            });

            area.push({
              x: timestamp,
              y: !isNil(aggregationMaxValue)
                ? rescale(aggregationMaxValue)
                : null,
              y0: !isNil(aggregationMinValue)
                ? rescale(aggregationMinValue)
                : null,
            });
          } else {
            // we have a null vlalue while previous was real
            const lastLineItem = line.at(-1);
            if (!isNil(lastLineItem)) {
              line.push({
                x: timestamp,
                y: lastLineItem.y,
              });
            }
            const lastAreaItem = area.at(-1);
            if (!isNil(lastAreaItem)) {
              area.push({
                x: timestamp,
                y: lastAreaItem.y,
                y0: lastAreaItem.y0,
              });
            }

            line.push({
              x: timestamp,
              y: null,
            });
            area.push({
              x: timestamp,
              y: null,
              y0: null,
            });
          }
        });
      }

      const item: ChoiceGraph = {
        choice,
        color,
        line: forFeedPage ? reduceStepLineSegments(line) : line,
        area: forFeedPage ? reduceStepAreaSegments(area) : area,
        scatter: scatter,
        active,
        highlighted,
        isClosed: !isNil(closeTime) ? new Date(closeTime) < new Date() : false,
      };
      if (item.line.length > 0) {
        item.line.push({
          x: !isNil(closeTime) ? closeTime / 1000 : latestTimestamp,
          y: item.line.at(-1)?.y ?? null,
        });
        item.area?.push({
          x: !isNil(closeTime) ? closeTime / 1000 : latestTimestamp,
          y: item?.area?.at(-1)?.y ?? null,
          y0: item?.area?.at(-1)?.y0 ?? null,
        });
      }
      if (!isNil(resolution)) {
        const lastLineItem = item.line.at(-1);
        const resolveTime = !isNil(closeTime)
          ? closeTime / 1000
          : latestTimestamp;
        if (
          ["yes", "no", "below_lower_bound", "above_upper_bound"].includes(
            resolution as string
          )
        ) {
          // binary group and out of borders cases
          let text = undefined;
          switch (resolution) {
            case "no":
              text = "No";
              break;
            case "yes":
              text = "Yes";
          }

          item.resolutionPoint = {
            x: resolveTime,
            y:
              resolution === "no" || resolution === "below_lower_bound" ? 0 : 1,
            text,
            x1: lastLineItem?.x,
            y1: lastLineItem?.y ?? undefined,
            placement:
              resolution === "below_lower_bound"
                ? "below"
                : resolution === "above_upper_bound"
                  ? "above"
                  : "in",
          };
        }

        if (isFinite(Number(resolution))) {
          const yPos = scaling
            ? unscaleNominalLocation(Number(resolution), scaling)
            : Number(resolution) ?? 0;
          // continuous group case
          item.resolutionPoint = {
            x: resolveTime,
            y: yPos,
            x1: lastLineItem?.x,
            y1: lastLineItem?.y ?? undefined,
            placement: yPos < 0 ? "below" : yPos > 1 ? "above" : "in",
          };
        } else if (
          typeof resolution === "string" &&
          // date question case
          isFinite(Number(Date.parse(resolution))) &&
          !isNil(scaling)
        ) {
          const dateResolution = getResolutionPoint({
            questionType: QuestionType.Date,
            resolution,
            resolveTime,
            scaling,
          });

          if (dateResolution) {
            const yPos = dateResolution.y ?? 0;
            item.resolutionPoint = {
              x: dateResolution.x,
              y: yPos,
              placement: yPos < 0 ? "below" : yPos > 1 ? "above" : "in",
              x1: lastLineItem?.x,
              y1: lastLineItem?.y ?? undefined,
            };
          }
        }
      }

      return item;
    }
  );

  const domainTimestamps =
    isAggregationsEmpty && !isNil(openTime)
      ? [openTime / 1000, latestTimestamp]
      : aggregation
        ? timestamps
        : [...timestamps, latestTimestamp];

  const xDomain = generateNumericXDomain(domainTimestamps, zoom);
  const fontSize = extraTheme ? getTickLabelFontSize(extraTheme) : undefined;
  const xScale = generateTimestampXScale(xDomain, width, fontSize);

  const activeGraphs = graphs.filter((g) => g.active);
  const communityCenterSources = activeGraphs.map((graph) => {
    const values = graph.line.map((point) => ({
      timestamp: point.x,
      y: point.y,
    }));
    return {
      minValues: values,
      maxValues: values,
      carryForward: true,
    };
  });
  const communityIntervalSources = activeGraphs.map((graph) => ({
    minValues: (graph.area ?? []).map((point) => ({
      timestamp: point.x,
      y: point.y0,
    })),
    maxValues: (graph.area ?? []).map((point) => ({
      timestamp: point.x,
      y: point.y,
    })),
    carryForward: true,
  }));
  const scatterCenterSources = activeGraphs.map((graph) => {
    const values = (graph.scatter ?? []).map((point) => ({
      timestamp: point.x,
      y: point.y,
    }));
    return {
      minValues: values,
      maxValues: values,
    };
  });
  const scatterIntervalSources = activeGraphs.map((graph) => ({
    minValues: (graph.scatter ?? []).map((point) => ({
      timestamp: point.x,
      y: point.y1 ?? point.y,
    })),
    maxValues: (graph.scatter ?? []).map((point) => ({
      timestamp: point.x,
      y: point.y2 ?? point.y,
    })),
  }));
  const resolutionSources = activeGraphs.flatMap((graph) => {
    if (isNil(graph.resolutionPoint)) return [];
    const values = [
      {
        timestamp: graph.resolutionPoint.x ?? latestTimestamp,
        y: graph.resolutionPoint.y,
      },
    ];
    return [{ minValues: values, maxValues: values }];
  });
  const effectiveYDomainOptions = resolveTimelineYDomainOptions(yDomainOptions);
  const useCenterValues = effectiveYDomainOptions.source === "centers";
  const domainSources = useCenterValues
    ? [...communityCenterSources, ...scatterCenterSources, ...resolutionSources]
    : [
        ...communityIntervalSources,
        // Keep medians as a fallback for histories without interval bounds.
        ...communityCenterSources,
        ...scatterIntervalSources,
        ...resolutionSources,
      ];
  const useFullYDomain = effectiveYDomainOptions.scope === "fullHistory";
  const generatedYDomain = generateTimeSeriesYDomain({
    sources: domainSources,
    timeRange: xDomain,
    isChartEmpty: !domainTimestamps.length,
    useFullYDomain,
    paddingRatio: effectiveYDomainOptions.paddingRatio,
  });
  const { originalYDomain, tickCoverageDomain } = generatedYDomain;
  // Binary questions default to the full [0, 1] axis regardless of how little the
  // forecast moves; `binaryYZoom` opts a chart out of that.
  const zoomedYDomain =
    questionType === QuestionType.Binary && !binaryYZoom
      ? originalYDomain
      : expandDomainToMinSpan(generatedYDomain.zoomedYDomain, minYSpan);

  const yScale = generateScale({
    displayType: questionType,
    axisLength: height,
    direction: ScaleDirection.Vertical,
    scaling: scaling,
    domain: originalYDomain,
    zoomedDomain: zoomedYDomain,
    forceTickCount: isEmbedded ? 5 : forFeedPage ? 3 : 6,
    alwaysShowTicks: true,
    tickCoverageDomain,
  });

  const yDomain = widenDomainToTicks(zoomedYDomain, yScale.ticks);
  const visibleYScale = restrictScaleTicksToDomain(yScale, yDomain);

  return { xScale, yScale: visibleYScale, graphs, xDomain, yDomain };
}

/**
 * Widens a y-domain about its midpoint until it spans at least `minSpan`, so a
 * barely-moving series can't zoom in far enough to render noise as movement.
 * A no-op without `minSpan`, which is how every caller that doesn't opt in
 * leaves it.
 *
 * When the widened window would run past 0 or 1 it slides back inside rather than
 * being clipped: a clipped domain would still be shorter than `minSpan` and so
 * still over-zoomed, which is the thing being guarded against.
 */
function expandDomainToMinSpan(
  domain: Tuple<number>,
  minSpan?: number
): Tuple<number> {
  if (isNil(minSpan) || minSpan <= 0) return domain;
  const [min, max] = domain;
  if (max - min >= minSpan) return domain;

  const target = Math.min(minSpan, 1);
  const mid = (min + max) / 2;
  let lower = mid - target / 2;
  let upper = mid + target / 2;
  if (lower < 0) {
    upper -= lower;
    lower = 0;
  }
  if (upper > 1) {
    lower -= upper - 1;
    upper = 1;
  }
  return [Math.max(0, lower), Math.min(1, upper)];
}
