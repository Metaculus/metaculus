import { Tuple } from "victory";

import {
  Bounds,
  Quartiles,
  QuestionType,
  QuestionWithNumericForecasts,
  Scaling,
} from "@/types/question";

export type TickFormat = (
  value: number,
  index?: number,
  ticks?: number[]
) => string;

export type Scale = {
  ticks: number[];
  tickFormat: TickFormat;
  cursorFormat?: TickFormat;
};

export type BaseChartData = {
  xScale: Scale;
  yScale: Scale;
};

export type LinePoint<X = number, Y = number | null> = {
  x: X;
  y: Y;
  y1?: Y;
  y2?: Y;
  symbol?: string;
  size?: number;
  resolved?: boolean;
};

export type Line<X = number, Y = number | null> = Array<LinePoint<X, Y>>;

export type AreaPoint<X = number, Y = number | null> = {
  x: X;
  y: Y;
  y0?: Y;
  resolved?: boolean;
};

export type Area<X = number, Y = number | null> = Array<AreaPoint<X, Y>>;

export type YDomain = {
  originalYDomain: Tuple<number>;
  zoomedYDomain: Tuple<number>;
};

export type TimelineYDomainOptions = {
  /** Whether the y-domain follows the visible x-window or remains stable across all history. Defaults to visibleWindow. */
  scope?: "fullHistory" | "visibleWindow";
  /** Values used to calculate the domain: forecast centers or uncertainty intervals. Defaults to intervals. */
  source?: "intervals" | "centers";
  /** Fraction of the observed value span added to both ends of the domain. Defaults to 0.05. */
  paddingRatio?: number;
};

export type TimelineYDomainSource = NonNullable<
  TimelineYDomainOptions["source"]
>;

/** Platform-wide timeline behavior: fit active uncertainty ranges in the visible x-window. */
export const DEFAULT_TIMELINE_Y_DOMAIN_OPTIONS = {
  scope: "visibleWindow",
  source: "intervals",
  paddingRatio: 0.05,
} as const satisfies Required<TimelineYDomainOptions>;

export function resolveTimelineYDomainOptions(
  options?: TimelineYDomainOptions
): Required<TimelineYDomainOptions> {
  return {
    scope: options?.scope ?? DEFAULT_TIMELINE_Y_DOMAIN_OPTIONS.scope,
    source: options?.source ?? DEFAULT_TIMELINE_Y_DOMAIN_OPTIONS.source,
    paddingRatio:
      options?.paddingRatio ?? DEFAULT_TIMELINE_Y_DOMAIN_OPTIONS.paddingRatio,
  };
}

export type FanDatum = {
  name: string;
  communityQuartiles?: Quartiles | null;
  userQuartiles?: Quartiles | null;
  resolvedValue?: number | null;
  optionScaling?: Scaling | null;
  type?: QuestionType.Binary | QuestionType.Numeric;
};

export type GroupFanDatum = {
  name: string;
  communityQuartiles: Quartiles | null;
  communityBounds: Bounds | null;
  userQuartiles: Quartiles | null;
  userBounds: Bounds | null;
  resolved: boolean;
  question: QuestionWithNumericForecasts;
};

export enum TimelineChartZoomOption {
  OneDay = "1d",
  OneWeek = "1w",
  TwoMonths = "2m",
  All = "all",
}

export type ContinuousAreaType =
  | "community"
  | "community_closed"
  | "community_resolved"
  | "user"
  | "user_previous"
  | "user_components";

export type ContinuousAreaHoverState = {
  x: number;
  // x is then the nearest bound and yData the probability mass beyond it
  isOutOfBounds?: boolean;
  yData: Record<ContinuousAreaType, number | null>;
};

export type ContinuousAreaGraphType = "pmf" | "cdf";

export enum ContinuousForecastInputType {
  Slider = "slider",
  Quantile = "quantile",
}

export enum EmbedChartType {
  Timeline = "timeline",
  Current = "current",
}

export enum ScaleDirection {
  Horizontal = "horizontal",
  Vertical = "vertical",
}
