import { isNil } from "lodash";
import { DomainTuple, VictoryThemeDefinition } from "victory";

import {
  BaseChartData,
  Line,
  ScaleDirection,
  TimelineChartZoomOption,
} from "@/types/charts";
import { ChoiceItem } from "@/types/choices";
import { QuestionType, Scaling } from "@/types/question";
import { ThemeColor } from "@/types/theme";
import {
  generateNumericXDomain,
  generateScale,
  generateTimestampXScale,
  getTickLabelFontSize,
} from "@/utils/charts/axis";
import { getSharedStepKeepMask } from "@/utils/charts/step_reducer";
import { scaleInternalLocation, unscaleNominalLocation } from "@/utils/math";

// Data for MultipleChoiceChart, kept free of React so OG images can draw the
// same stacked timeline on the server.

type ColoredLinePoint = {
  x: number;
  y: number | null;
  y1?: number;
  y2?: number;
  color: ThemeColor;
};

type ColoredLine = ColoredLinePoint[];

export type ChoiceGraph = {
  line: Line;
  scatter?: Line;
  resolutionPoint?: {
    x?: number;
    y: number;
    color?: ThemeColor;
  };
  choice: string;
  color: ThemeColor;
  active: boolean;
  highlighted: boolean;
};
export type MultipleChoiceChartData = BaseChartData & {
  graphs: ChoiceGraph[];
  userScatters: ColoredLine;
  xDomain: DomainTuple;
  yDomain: DomainTuple;
};

const roundToDecimals = (value: number, decimals = 3): number => {
  return Number(Math.round(Number(value + "e" + decimals)) + "e-" + decimals);
};

export function buildMultipleChoiceChartData({
  height,
  width,
  choiceItems,
  timestamps,
  actualCloseTime,
  zoom,
  scaling,
  aggregation,
  extraTheme,
  hideCP,
  isAggregationsEmpty,
  openTime,
  forFeedPage,
}: {
  timestamps: number[];
  actualCloseTime?: number | null;
  choiceItems: ChoiceItem[];
  width: number;
  height: number;
  zoom: TimelineChartZoomOption;
  scaling?: Scaling;
  aggregation?: boolean;
  extraTheme?: VictoryThemeDefinition;
  hideCP?: boolean;
  isAggregationsEmpty?: boolean;
  openTime?: number | null;
  forFeedPage?: boolean;
}): MultipleChoiceChartData {
  const closeTimes = choiceItems
    .map(({ closeTime }) => closeTime)
    .filter((t) => t !== undefined);
  const latestTimestamp = actualCloseTime
    ? Math.min(actualCloseTime / 1000, Date.now() / 1000)
    : !!closeTimes.length && closeTimes.length === choiceItems.length
      ? Math.min(
          Math.max(...closeTimes.map((t) => t / 1000)),
          Date.now() / 1000
        )
      : Date.now() / 1000;

  const activeItems = choiceItems.filter((c) => c.active);
  const shouldNormalize = activeItems.length > 1;

  // Feed previews: downsample the CP timelines on a single shared index grid so
  // every stacked option keeps identical x-coordinates. Reducing each option's
  // line independently would desync the grids and corrupt VictoryStack. Keeping
  // any index where some active option changes value is lossless for stepAfter.
  const cpKeepMask =
    forFeedPage && !hideCP && activeItems.length > 0
      ? getSharedStepKeepMask(
          activeItems.map((it) => it.aggregationValues),
          activeItems[0]?.aggregationValues.length ?? 0
        )
      : null;

  // for MC questions userTimestamps will be the same array for every choice item
  const userTimestamps = choiceItems[0]?.userTimestamps ?? [];
  const userScatters: ColoredLine = [];
  userTimestamps.forEach((timestamp, timestampIndex) => {
    const denom = shouldNormalize
      ? activeItems.reduce((sum, it) => {
          const v = it.userValues[timestampIndex];
          return v != null ? sum + v : sum;
        }, 0)
      : 1;

    if (shouldNormalize && denom === 0) return;

    let cum = 0;
    activeItems.forEach((it) => {
      const raw = it.userValues[timestampIndex];
      if (raw == null) return;
      const v = shouldNormalize ? raw / (denom || 1) : raw;
      const y1 = cum;
      const y2 = roundToDecimals(cum + v);
      cum = y2;

      userScatters.push({
        x: timestamp,
        y: v,
        y1,
        y2,
        color: it.color,
      });
    });
  });

  const graphs: ChoiceGraph[] = isAggregationsEmpty
    ? []
    : choiceItems.map(
        ({
          choice,
          aggregationTimestamps,
          aggregationValues,
          userTimestamps,
          userValues,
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
          userTimestamps.forEach((timestamp, timestampIndex) => {
            const userValue = userValues[timestampIndex];

            // build user scatter points
            if (
              !scatter.length ||
              userValue ||
              isNil(scatter[scatter.length - 1]?.y)
            ) {
              // we are either starting or have a real value or previous value is null
              scatter.push({
                x: timestamp,
                y: userValue ? rescale(userValue) : null,
                symbol: "circle",
              });
            } else {
              // we have a null value while previous was real
              const lastScatterItem = scatter.at(-1);
              if (!isNil(lastScatterItem)) {
                scatter.push({
                  x: timestamp,
                  y: lastScatterItem.y,
                  symbol: "x",
                });
              }

              scatter.push({
                x: timestamp,
                y: null,
                symbol: "circle",
              });
            }
          });
          if (!hideCP) {
            aggregationTimestamps.forEach((timestamp, timestampIndex) => {
              // Drop indices no active option changes at (feed only). Endpoints
              // and every value/null transition stay, so stepAfter is unchanged.
              if (active && cpKeepMask?.[timestampIndex] === false) {
                return;
              }
              const aggregationValue = aggregationValues[timestampIndex];
              // build line (CP data)
              const val =
                aggregationValue != null ? rescale(aggregationValue) : null;

              const denom = shouldNormalize
                ? activeItems.reduce((sum, it) => {
                    const av = it.aggregationValues[timestampIndex];
                    if (av == null) return sum;
                    const rv =
                      scaling && it.scaling
                        ? unscaleNominalLocation(
                            scaleInternalLocation(av, it.scaling),
                            scaling
                          )
                        : av;
                    return sum + rv;
                  }, 0)
                : 1;

              const y =
                val != null
                  ? shouldNormalize
                    ? val / (denom || 1)
                    : val
                  : null;

              if (!line.length || y || isNil(line[line.length - 1]?.y)) {
                // we are either starting or have a real value or previous value is null
                line.push({
                  x: timestamp,
                  y,
                });
              } else {
                // we have a null vlalue while previous was real
                const lastLineItem = line.at(-1);
                if (!isNil(lastLineItem)) {
                  line.push({
                    x: timestamp - 1e-5, // backdate by 1/100000s
                    y: lastLineItem.y,
                  });
                }

                line.push({
                  x: timestamp,
                  y: null,
                });
              }
            });
          }

          const item: ChoiceGraph = {
            choice,
            color,
            line,
            scatter,
            active,
            highlighted,
          };
          const resolveTime = closeTime ? closeTime / 1000 : latestTimestamp;
          if (item.line.length > 0) {
            item.line.push({
              x: resolveTime,
              y: item.line.at(-1)?.y ?? null,
            });
          }

          // Resolved item will be alwasys the first on the chart so we are good
          // to simply set y as last value of it without any additional calculations
          if (!isNil(resolution)) {
            const lastIdx = Math.max(
              0,
              (choiceItems[0]?.aggregationValues.length ?? 1) - 1
            );

            const denom = shouldNormalize
              ? activeItems.reduce((sum, it) => {
                  const av = it.aggregationValues[lastIdx];
                  if (av == null) return sum;
                  const rv =
                    scaling && it.scaling
                      ? unscaleNominalLocation(
                          scaleInternalLocation(av, it.scaling),
                          scaling
                        )
                      : av;
                  return sum + rv;
                }, 0)
              : 1;

            let y = 0;
            for (const choiceItem of choiceItems) {
              if (shouldNormalize && !choiceItem.active) continue;

              const lastValue = choiceItem.aggregationValues.at(-1);
              if (isNil(lastValue)) continue;

              const rv =
                scaling && choiceItem.scaling
                  ? unscaleNominalLocation(
                      scaleInternalLocation(lastValue, choiceItem.scaling),
                      scaling
                    )
                  : lastValue;

              const contrib = shouldNormalize ? (denom ? rv / denom : 0) : rv;

              if (choiceItem.choice === choice) {
                y = y + contrib / 2;
                break;
              }
              y = y + contrib;
            }

            if (resolution === choice) {
              item.resolutionPoint = {
                x: resolveTime,
                y,
              };
            }
          }

          return item;
        }
      );

  const domainTimestamps =
    isAggregationsEmpty && !!openTime
      ? [openTime / 1000, latestTimestamp]
      : aggregation
        ? timestamps
        : [...timestamps, latestTimestamp];

  const xDomain = generateNumericXDomain(domainTimestamps, zoom);
  const fontSize = extraTheme ? getTickLabelFontSize(extraTheme) : undefined;
  const xScale = generateTimestampXScale(xDomain, width, fontSize);

  const originalYDomain: DomainTuple = [0, 1];

  const yScale = generateScale({
    displayType: QuestionType.MultipleChoice,
    axisLength: height,
    direction: ScaleDirection.Vertical,
    scaling,
    domain: originalYDomain,
    forceTickCount: forFeedPage ? 3 : 6,
    alwaysShowTicks: true,
  });

  return {
    xScale,
    yScale: { ...yScale },
    graphs,
    userScatters,
    xDomain,
    yDomain: [0, 1.02],
  };
}
