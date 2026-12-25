import { isNil } from "lodash";

import {
  Area,
  ContinuousForecastInputType,
  GroupFanDatum,
  Line,
  Scale,
  ScaleDirection,
  YDomain,
} from "@/types/charts";
import { PostGroupOfQuestions } from "@/types/post";
import {
  Bounds,
  Quartiles,
  QuestionType,
  QuestionWithNumericForecasts,
  Scaling,
} from "@/types/question";
import {
  generateScale,
  generateYDomain,
  restrictScaleTicksToDomain,
  widenDomainToTicks,
} from "@/utils/charts/axis";
import { getLineGraphTypeFromQuestion } from "@/utils/charts/helpers";
import { getResolutionPosition } from "@/utils/charts/resolution";
import {
  getQuantileNumericForecastDataset,
  getSliderNumericForecastDataset,
} from "@/utils/forecasts/dataset";
import { isForecastActive } from "@/utils/forecasts/helpers";
import {
  extractPrevBinaryForecastValue,
  extractPrevNumericForecastValue,
} from "@/utils/forecasts/initial_values";
import {
  computeQuartilesFromCDF,
  getCdfBounds,
  scaleInternalLocation,
  unscaleNominalLocation,
} from "@/utils/math";
import { getQuestionForecastAvailability } from "@/utils/questions/forecastAvailability";
import { sortGroupPredictionOptions } from "@/utils/questions/groupOrdering";
import { isUnsuccessfullyResolved } from "@/utils/questions/resolution";

// Data side of FanChart, kept free of client code so the server-rendered
// preview image can build the same chart.

export type NormalizedFanDatum = {
  name: string;
  communityQuartiles: Quartiles | null;
  userQuartiles: Quartiles | null;
  communityBounds: Bounds | null;
  userBounds: Bounds | null;
  resolved: boolean;
  resolvedValue?: number | null;
  optionScaling: Scaling | null;
  question?: QuestionWithNumericForecasts;
  type: QuestionType.Binary | QuestionType.Numeric | QuestionType.Date;
};

export type FanGraphPoint = {
  x: string;
  y: number;
  resolved?: boolean;
  unsuccessfullyResolved?: boolean;
  placement?: "in" | "below" | "above";
};

export function normalizeGroupFanOptions(
  group: PostGroupOfQuestions<QuestionWithNumericForecasts>
): NormalizedFanDatum[] {
  return getFanOptions(group).map((opt) => ({
    name: opt.name,
    communityQuartiles: opt.communityQuartiles,
    userQuartiles: opt.userQuartiles,
    communityBounds: opt.communityBounds,
    userBounds: opt.userBounds,
    resolved: opt.resolved,
    optionScaling: opt.question?.scaling ?? null,
    question: opt.question,
    type: (opt.question?.type === QuestionType.Binary
      ? QuestionType.Binary
      : opt.question?.type === QuestionType.Date
        ? QuestionType.Date
        : QuestionType.Numeric) as
      | QuestionType.Binary
      | QuestionType.Numeric
      | QuestionType.Date,
  }));
}

export function buildFanChartData({
  options,
  height,
  forceTickCount,
  fixedYDomain,
  forFeedPage,
}: {
  options: NormalizedFanDatum[];
  height: number;
  forceTickCount?: number;
  fixedYDomain?: [number, number];
  forFeedPage?: boolean;
}) {
  if (!options.length) {
    return {
      communityLines: [] as (Line<string> | null)[],
      communityAreas: [] as (Area<string> | null)[],
      communityPoints: [] as FanGraphPoint[],
      userPoints: [] as FanGraphPoint[],
      resolutionPoints: [] as FanGraphPoint[],
      emptyPoints: [] as FanGraphPoint[],
      yScale: {
        ticks: [],
        tickFormat: (v: number) => String(v),
      } as Scale,
      yDomain: [0, 1] as [number, number],
    };
  }

  const groupType: QuestionType = options[0]?.type ?? QuestionType.Numeric;
  const isBinaryGroup = groupType === QuestionType.Binary;

  const communityLines: (Line<string> | null)[] = [];
  const communityAreas: (Area<string> | null)[] = [];
  const userArea: Area<string> = [];
  const communityPoints: FanGraphPoint[] = [];
  const userPoints: FanGraphPoint[] = [];
  const resolutionPoints: FanGraphPoint[] = [];
  const emptyPoints: FanGraphPoint[] = [];

  const scaling = getFanGraphScaling(options);

  let fixedInternal: [number, number] | undefined;
  if (fixedYDomain && scaling.range_min != null && scaling.range_max != null) {
    const [a, b] = fixedYDomain;
    fixedInternal = [
      unscaleNominalLocation(a, scaling),
      unscaleNominalLocation(b, scaling),
    ] as [number, number];
    const lo = Math.max(0, Math.min(fixedInternal[0], fixedInternal[1]));
    const hi = Math.min(1, Math.max(fixedInternal[0], fixedInternal[1]));
    fixedInternal = [lo, hi];
  }

  let lastPointResolved = false;

  for (const option of options) {
    const unsuccessfullyResolved = option.question
      ? isUnsuccessfullyResolved(option.question.resolution)
      : false;

    const questionForecastAvailability = option.question
      ? getQuestionForecastAvailability(option.question)
      : { isEmpty: false, cpRevealsOn: null as number | null };

    const isResolved = !!option.resolved && !unsuccessfullyResolved;

    if (unsuccessfullyResolved) {
      emptyPoints.push({ x: option.name, y: 0, unsuccessfullyResolved: true });
      continue;
    }

    if (option.resolved) {
      const yVal =
        Number.isFinite(option.resolvedValue) && option.resolvedValue != null
          ? (option.resolvedValue as number)
          : option.question
            ? getResolutionPosition({ question: option.question, scaling })
            : NaN;

      // Compared before the log transform too: a resolution past a log
      // scale's zero point (allowed with an open bound) maps to NaN, which
      // would also poison the y domain.
      const resolution = option.question?.resolution;
      const nominal = isNil(resolution) ? NaN : Number(resolution);
      const isAboveUpperBound =
        resolution === "above_upper_bound" ||
        yVal > 1 ||
        (!isNil(scaling.range_max) && nominal > scaling.range_max);
      const isBelowLowerBound =
        resolution === "below_lower_bound" ||
        yVal < 0 ||
        (!isNil(scaling.range_min) && nominal < scaling.range_min);

      resolutionPoints.push({
        x: option.name,
        y: Number.isFinite(yVal)
          ? yVal
          : isBelowLowerBound
            ? 0
            : isAboveUpperBound
              ? 1
              : yVal,
        unsuccessfullyResolved: false,
        resolved: true,
        placement: isAboveUpperBound
          ? "above"
          : isBelowLowerBound
            ? "below"
            : "in",
      });
    }

    if (
      questionForecastAvailability.isEmpty ||
      questionForecastAvailability.cpRevealsOn
    ) {
      emptyPoints.push({ x: option.name, y: 0, unsuccessfullyResolved: false });
      continue;
    }

    if (option.communityQuartiles) {
      const {
        linePoint: communityLinePoint,
        areaPoint: communityAreaPoint,
        point: communityPoint,
      } = getOptionGraphData({
        name: option.name,
        quartiles: option.communityQuartiles,
        optionScaling: option.optionScaling,
        scaling,
        withoutScaling: isBinaryGroup,
        resolved: isResolved,
      });

      if (!unsuccessfullyResolved) {
        if (communityLines.length === 0) {
          communityLines.push([
            { ...communityLinePoint, resolved: isResolved },
          ]);
          communityAreas.push([
            { ...communityAreaPoint, resolved: isResolved },
          ]);
        } else {
          communityLines.push([
            {
              ...(communityLines.at(-1)?.at(-1) ?? communityLinePoint),
              resolved: lastPointResolved,
            },
            { ...communityLinePoint, resolved: isResolved },
          ]);
          communityAreas.push([
            {
              ...(communityAreas.at(-1)?.at(-1) ?? communityAreaPoint),
              resolved: lastPointResolved,
            },
            { ...communityAreaPoint, resolved: isResolved },
          ]);
        }
        communityPoints.push(communityPoint);
        lastPointResolved = isResolved;
      } else {
        communityLines.push(null);
        communityAreas.push(null);
      }
    }

    if (option.userQuartiles) {
      const { areaPoint: userAreaPoint, point: userPoint } = getOptionGraphData(
        {
          name: option.name,
          quartiles: option.userQuartiles,
          optionScaling: option.optionScaling,
          scaling,
          withoutScaling: isBinaryGroup,
          resolved: option.resolved ?? false,
        }
      );
      if (!isBinaryGroup) userArea.push(userAreaPoint);
      userPoints.push(userPoint);
    }
  }

  const { originalYDomain, zoomedYDomain, tickCoverageDomain } =
    generateFanGraphYDomain({
      communityAreas,
      userArea,
      resolutionPoints: isBinaryGroup ? [] : resolutionPoints,
      includeClosestBoundOnZoom: isBinaryGroup,
    });

  const finalOriginal = fixedInternal ?? originalYDomain;
  const finalZoom = fixedInternal ?? zoomedYDomain;

  const yScale = generateScale({
    displayType: groupType,
    axisLength: height,
    direction: ScaleDirection.Vertical,
    scaling,
    domain: finalOriginal,
    zoomedDomain: finalZoom,
    forceTickCount: forceTickCount ?? (forFeedPage ? 3 : 6),
    alwaysShowTicks: true,
    tickCoverageDomain: fixedInternal ? undefined : tickCoverageDomain,
  });
  const yDomain = widenDomainToTicks(finalZoom, yScale.ticks);
  const visibleYScale = restrictScaleTicksToDomain(yScale, yDomain);

  resolutionPoints.forEach((pt) => {
    if (pt.unsuccessfullyResolved) {
      pt.y = Math.round(((finalZoom[0] + finalZoom[1]) / 2) * 100) / 100;
    } else if (isBinaryGroup) {
      pt.y = pt.y === 0 ? finalZoom[0] : finalZoom[1];
    }
  });
  emptyPoints.forEach((pt) => {
    pt.y = Math.round(((finalZoom[0] + finalZoom[1]) / 2) * 100) / 100;
  });

  const [lo, hi] = finalZoom;
  userPoints.forEach((pt) => {
    if (Number.isFinite(pt.y)) {
      pt.y = Math.max(lo, Math.min(hi, pt.y));
    }
  });

  return {
    communityLines,
    communityAreas,
    communityPoints,
    userPoints,
    resolutionPoints,
    emptyPoints,
    yScale: visibleYScale,
    yDomain: yDomain as [number, number],
  };
}

function getFanGraphScaling(options: NormalizedFanDatum[]): Scaling {
  const zeroPoints: number[] = [];
  const rangeMaxValues: number[] = [];
  const rangeMinValues: number[] = [];
  for (const option of options) {
    const sc = option.optionScaling;
    if (sc && typeof sc.zero_point === "number" && option.communityQuartiles) {
      zeroPoints.push(sc.zero_point);
    }
    if (sc && typeof sc.range_max === "number") {
      rangeMaxValues.push(sc.range_max);
    }
    if (sc && typeof sc.range_min === "number") {
      rangeMinValues.push(sc.range_min);
    }
  }

  const scaling: Scaling = {
    range_max: rangeMaxValues.length > 0 ? Math.max(...rangeMaxValues) : null,
    range_min: rangeMinValues.length > 0 ? Math.min(...rangeMinValues) : null,
    zero_point: zeroPoints.length > 0 ? Math.min(...zeroPoints) : null,
  };
  if (scaling.range_max === scaling.range_min && scaling.range_max === 0) {
    scaling.range_max = 1;
  }

  // we can have mixes of log and linear scaled options
  // which leads to a derived zero point inside the range which is invalid
  // so just ignore the log scaling in this case
  if (
    scaling.zero_point !== null &&
    !isNil(scaling.range_min) &&
    !isNil(scaling.range_max) &&
    scaling.range_min <= scaling.zero_point &&
    scaling.zero_point <= scaling.range_max
  ) {
    scaling.zero_point = null;
  }

  return scaling;
}

function generateFanGraphYDomain({
  communityAreas,
  resolutionPoints,
  userArea,
  includeClosestBoundOnZoom,
}: {
  communityAreas: Array<Area<string> | null>;
  userArea: Area<string>;
  resolutionPoints: Array<FanGraphPoint>;
  includeClosestBoundOnZoom?: boolean;
}): YDomain & { tickCoverageDomain: [number, number] | undefined } {
  const originalYDomain: [number, number] = [0, 1];
  const fallback = {
    originalYDomain,
    zoomedYDomain: originalYDomain,
    tickCoverageDomain: undefined,
  };

  const combinedAreaData = [
    ...communityAreas.map((a) => (a ? a : [])),
    ...userArea,
  ];
  const minValues: number[] = [];
  const maxValues: number[] = [];
  for (const areaPoint of combinedAreaData.flat()) {
    if (!isNil(areaPoint.y0)) minValues.push(areaPoint.y0);
    if (!isNil(areaPoint.y)) maxValues.push(areaPoint.y);
  }
  for (const rp of resolutionPoints) {
    if (!isNil(rp.y)) {
      minValues.push(rp.y);
      maxValues.push(rp.y);
    }
  }
  const minValue = minValues.length ? Math.min(...minValues) : null;
  const maxValue = maxValues.length ? Math.max(...maxValues) : null;

  if (isNil(minValue) || isNil(maxValue)) return fallback;

  return {
    ...generateYDomain({ minValue, maxValue, includeClosestBoundOnZoom }),
    tickCoverageDomain: [minValue, maxValue],
  };
}

function getOptionGraphData({
  name,
  quartiles,
  scaling,
  optionScaling,
  withoutScaling,
  resolved,
}: {
  name: string;
  quartiles: Quartiles;
  optionScaling: Scaling | null;
  scaling: Scaling;
  withoutScaling: boolean;
  resolved: boolean;
}) {
  if (withoutScaling || !optionScaling) {
    return {
      linePoint: {
        x: name,
        y: quartiles.median,
      },
      areaPoint: {
        x: name,
        y0: quartiles.lower25,
        y: quartiles.upper75,
      },
      point: {
        x: name,
        y: quartiles.median,
        resolved,
      },
    };
  }

  // scale up the values to nominal values
  // then unscale by the derived scaling
  const median = unscaleNominalLocation(
    scaleInternalLocation(quartiles.median, optionScaling),
    scaling
  );
  const lower25 = unscaleNominalLocation(
    scaleInternalLocation(quartiles.lower25, optionScaling),
    scaling
  );
  const upper75 = unscaleNominalLocation(
    scaleInternalLocation(quartiles.upper75, optionScaling),
    scaling
  );

  return {
    linePoint: {
      x: name,
      y: median,
    },
    areaPoint: {
      x: name,
      y0: lower25,
      y: upper75,
    },
    point: {
      x: name,
      y: median,
      resolved: false,
    },
  };
}

/**
 * Blanks x-axis labels at a regular step when the longest one doesn't fit.
 * `charWidth` is the average character width of the tick label font.
 */
export function thinFanAxisLabels(
  labels: string[],
  chartWidth: number,
  charWidth: number
) {
  const labelMargin = 5;
  if (!charWidth) return labels;

  const maxLabelLength = Math.max(...labels.map((l) => l.length));
  const maxLabelWidth = maxLabelLength * charWidth + labelMargin;
  const averageChartPaddingXAxis = 100;
  let availableSpacePerLabel =
    (chartWidth - averageChartPaddingXAxis) / labels.length;

  if (maxLabelWidth < availableSpacePerLabel) {
    return labels;
  }

  let step = 1;
  let visibleLabelsCount = labels.length;

  while (maxLabelWidth >= availableSpacePerLabel && step < labels.length) {
    visibleLabelsCount = Math.ceil(labels.length / step);
    availableSpacePerLabel = chartWidth / visibleLabelsCount;
    step++;
  }

  return labels.map((label, index) => (index % step === 0 ? label : ""));
}

/** First, middle and last option with their CP (or resolution) values. */
export function getEmbedFanLegendItems(
  options: NormalizedFanDatum[],
  tickFormat: Scale["tickFormat"]
): Array<{ name: string; valueText: string }> {
  const names = options.map((o) => o.name).filter(Boolean);
  const n = names.length;
  const legendNames =
    n <= 3
      ? names
      : Array.from(
          new Set([names[0], names[Math.floor(n / 2)], names[n - 1]])
        ).filter((v): v is string => typeof v === "string" && v.length > 0);
  if (legendNames.length === 0) return [];

  const map = new Map(options.map((o) => [o.name, o]));
  return legendNames.map((name) => {
    const o = map.get(name);
    const raw =
      o?.resolved && typeof o.resolvedValue === "number"
        ? o.resolvedValue
        : (o?.communityQuartiles?.median ?? null);
    const valueText =
      typeof raw === "number" && Number.isFinite(raw) ? tickFormat(raw) : "—";
    return { name, valueText };
  });
}

export function getEvenTicks(
  domain: [number, number],
  count: number
): number[] {
  const [lo, hi] = domain;
  if (count <= 1) return [lo];
  const step = (hi - lo) / (count - 1);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const v = lo + step * i;
    out.push(Math.abs(v) < 1e-9 ? 0 : v);
  }
  return out;
}

function getFanOptions(
  group: PostGroupOfQuestions<QuestionWithNumericForecasts>
): GroupFanDatum[] {
  const { questions } = group;

  const groupType = questions.at(0)?.type;
  if (!groupType) {
    console.warn("Can't generate fan options. Group type is not defined.");
    return [];
  }

  const graphType = getLineGraphTypeFromQuestion(groupType);
  if (!graphType) {
    console.warn("Can't generate fan options. Graph type is not supported.");
    return [];
  }

  const sortedQuestions = sortGroupPredictionOptions(questions, group);

  return graphType === "binary"
    ? getFanOptionsFromBinaryGroup(sortedQuestions)
    : getFanOptionsFromContinuousGroup(sortedQuestions);
}

function getFanOptionsFromContinuousGroup(
  questions: QuestionWithNumericForecasts[]
): GroupFanDatum[] {
  return questions
    .map((q) => {
      const latest = q.my_forecasts?.latest;
      const activeForecast =
        latest && isForecastActive(latest) ? latest : undefined;
      const userForecast = extractPrevNumericForecastValue(
        activeForecast?.distribution_input
      );

      let userCdf: number[] | null = null;
      if (userForecast?.components) {
        userForecast.type === ContinuousForecastInputType.Slider
          ? (userCdf = getSliderNumericForecastDataset(
              userForecast.components,
              q
            ).cdf)
          : (userCdf = getQuantileNumericForecastDataset(
              userForecast.components,
              q
            ).cdf);
      } else if (activeForecast?.forecast_values.length) {
        // distribution_input is absent for bots
        // forecast_values still holds the full CDF, so fall back to it.
        userCdf = activeForecast.forecast_values;
      }

      return {
        name: q.label,
        communityCdf:
          q.aggregations[q.default_aggregation_method].latest
            ?.forecast_values ?? [],
        userCdf: userCdf,
        resolved: q.resolution !== null,
        question: q,
      };
    })
    .map(({ name, communityCdf, resolved, question, userCdf }) => ({
      name,
      communityQuartiles: communityCdf.length
        ? (computeQuartilesFromCDF(communityCdf) ?? null)
        : null,
      communityBounds: getCdfBounds(communityCdf) ?? null,
      userQuartiles: userCdf?.length ? computeQuartilesFromCDF(userCdf) : null,
      userBounds: userCdf ? (getCdfBounds(userCdf) ?? null) : null,
      resolved,
      question,
    }));
}

function getFanOptionsFromBinaryGroup(
  questions: QuestionWithNumericForecasts[]
): GroupFanDatum[] {
  return questions.map((q) => {
    const aggregation = q.aggregations[q.default_aggregation_method].latest;
    const resolved = q.resolution !== null;

    const latest = q.my_forecasts?.latest;
    const userForecast = extractPrevBinaryForecastValue(
      latest && isForecastActive(latest) ? latest.forecast_values[1] : null
    );

    return {
      name: q.label,
      communityQuartiles: aggregation
        ? {
            median: aggregation.centers?.[0] ?? 0,
            lower25: aggregation.interval_lower_bounds?.[0] ?? 0,
            upper75: aggregation.interval_upper_bounds?.[0] ?? 0,
          }
        : null,
      communityBounds: null,
      userQuartiles: userForecast
        ? {
            lower25: userForecast / 100,
            median: userForecast / 100,
            upper75: userForecast / 100,
          }
        : null,
      userBounds: null,
      resolved,
      question: q,
    };
  });
}
