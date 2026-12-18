import type { Messages } from "next-intl";

import {
  DENSITY_STEPS,
  interpolate,
  linearPosition,
  Point,
  TIMELINE_END,
  toPath,
  YEAR_MIN,
} from "./forecast";
import { AreaSectionCopy } from "../data/area_sections";
import { WorldArea, WorldQuestion } from "../data/questions";

type MessageKey = keyof Messages;

const FORECAST_CARD_COUNT = 3;

const areaQuestions = (questions: WorldQuestion[], area: WorldArea) =>
  questions.filter((q) => q.area === area);

const statementsFor = (questions: WorldQuestion[], area: WorldArea) =>
  areaQuestions(questions, area).sort((a, b) => a.median - b.median);

export type Period = { from: number; to: number; textKeys: MessageKey[] };

export const periodsFor = (
  questions: WorldQuestion[],
  area: WorldArea,
  copy: AreaSectionCopy
): Period[] => {
  const byYear = new Map<number, MessageKey[]>();
  areaQuestions(questions, area).forEach((question) => {
    const year = question.firstLikelyYear;
    const text = copy.questions[question.id];
    if (year == null || !text) return;
    const pair = question.pairId
      ? questions.find((q) => q.id === question.pairId)
      : undefined;
    const pairYear = pair ? pair.firstLikelyYear : null;
    const lagging =
      question.kind === "cap" &&
      !!pair &&
      !(pairYear != null && pairYear <= year);
    const key = lagging && text.gapKey ? text.gapKey : text.nowKey;
    byYear.set(year, [...(byYear.get(year) ?? []), key]);
  });

  const years = [...byYear.keys()].sort((a, b) => a - b);
  const periods: Period[] = [];
  const first = years[0];
  if (first != null && first > YEAR_MIN) {
    periods.push({ from: YEAR_MIN, to: first - 1, textKeys: [copy.introKey] });
  }
  years.forEach((year, i) =>
    periods.push({
      from: year,
      to: (years[i + 1] ?? TIMELINE_END) - 1,
      textKeys: byYear.get(year) ?? [],
    })
  );
  return periods;
};

export const earliestQuestions = (
  questions: WorldQuestion[],
  area: WorldArea
) => statementsFor(questions, area).slice(0, FORECAST_CARD_COUNT);

export type Lane = {
  question: WorldQuestion;
  // The other lane of a hand-set capability and adoption pair.
  partnerIndex: number | null;
  // An adoption moved up to sit right under the capability that links to it.
  linkedAdoption: boolean;
};

// Date order, except that each adoption a capability links to (pairId) sits
// right under that capability. A link only counts when both questions are in
// the list, and a question is in one pair at most.
const lanesFor = (statements: WorldQuestion[]): Lane[] => {
  const byId = new Map(statements.map((q) => [q.id, q]));
  const adoptionOf = new Map<string, WorldQuestion>();
  const paired = new Set<string>();
  statements.forEach((capability) => {
    const adoption = capability.pairId ? byId.get(capability.pairId) : null;
    if (
      !adoption ||
      adoption.id === capability.id ||
      paired.has(capability.id) ||
      paired.has(adoption.id)
    ) {
      return;
    }
    adoptionOf.set(capability.id, adoption);
    paired.add(capability.id).add(adoption.id);
  });

  const lanes: Lane[] = [];
  statements.forEach((question) => {
    const adoption = adoptionOf.get(question.id);
    if (adoption) {
      const index = lanes.length;
      lanes.push(
        { question, partnerIndex: index + 1, linkedAdoption: false },
        { question: adoption, partnerIndex: index, linkedAdoption: true }
      );
    } else if (!paired.has(question.id)) {
      lanes.push({ question, partnerIndex: null, linkedAdoption: false });
    }
  });
  return lanes;
};

// An area's forecasts in the order the deck, the lanes, the phone's cards and
// the overlay's list all step through them.
export const areaLanes = (questions: WorldQuestion[], area: WorldArea) =>
  lanesFor(statementsFor(questions, area));

export const LANE_YEARS = [2030, 2035, 2040, 2045, 2050];

// A forecast still open when the area card's timeline ends.
export const isOpenEnded = (p90: number) => p90 >= TIMELINE_END;

// From under the capability's dot down to the adoption's bar: onto it, or
// round a corner to whichever end of the bar is nearer.
export const pairLinkPath = (
  x: number,
  fromY: number,
  toY: number,
  barStart: number,
  barEnd: number
) => {
  if (barStart > x + 14) {
    return `M${x} ${fromY}V${toY - 6}Q${x} ${toY} ${x + 6} ${toY}H${barStart - 4}`;
  }
  if (barEnd < x - 14) {
    return `M${x} ${fromY}V${toY - 6}Q${x} ${toY} ${x - 6} ${toY}H${barEnd + 4}`;
  }
  return `M${x} ${fromY}V${toY - 7}`;
};

const AXIS_LABEL_GAP = 8;

// A year's label is centred on its tick, pulled inside at the chart's edges,
// and left out when it would touch the one before it.
const axisTicks = (xs: number[], width: number, labelWidth: number) => {
  const placed: [number, number][] = [];
  return xs.map((x) => {
    let left = x - labelWidth / 2;
    let align: "start" | "center" | "end" = "center";
    if (left < 0) {
      align = "start";
      left = x;
    } else if (left + labelWidth > width + 1) {
      align = "end";
      left = x - labelWidth;
    }
    const right = left + labelWidth;
    const hidden = placed.some(
      ([from, to]) =>
        left < to + AXIS_LABEL_GAP && right > from - AXIS_LABEL_GAP
    );
    if (!hidden) placed.push([left, right]);
    return { align, hidden };
  });
};

export type LaneAxis = ReturnType<typeof laneAxis>;

// The area card's lanes: an even scale that fits the chart, with today under
// the middle of its pill and the end of the timeline at the right edge.
// `position` is a date's place as a fraction of the chart's width.
export const laneAxis = (
  {
    width,
    pill,
    axisLabel,
  }: { width: number; pill: number; axisLabel: number },
  today: number
) => {
  const todayX = Math.round(pill / 2);
  const position = (t: number) =>
    Math.max(
      0,
      Math.min(
        1,
        (todayX + ((t - today) * (width - todayX)) / (TIMELINE_END - today)) /
          width
      )
    );
  const years = LANE_YEARS.filter((year) => year > today);
  return {
    width,
    todayX,
    position,
    years,
    ticks: axisTicks(
      years.map((year) => position(year) * width),
      width,
      axisLabel
    ),
    pillLeft: Math.max(
      0,
      Math.min(width - pill, Math.round(todayX + 0.6 - pill / 2))
    ),
  };
};

export const DENSITY_WIDTH = 350;
export const DENSITY_HEIGHT = 28;

const densityCache = new WeakMap<WorldQuestion, Point[]>();

const densityPoints = (question: WorldQuestion) => {
  const cached = densityCache.get(question);
  if (cached) return cached;
  const points = question.density.map((value, i): Point => {
    const year = YEAR_MIN + ((TIMELINE_END - YEAR_MIN) * i) / DENSITY_STEPS;
    return [
      linearPosition(year) * DENSITY_WIDTH,
      DENSITY_HEIGHT - 1 - value * (DENSITY_HEIGHT - 4),
    ];
  });
  densityCache.set(question, points);
  return points;
};

export const densityPaths = (question: WorldQuestion) => {
  const line = toPath(densityPoints(question));
  return {
    line,
    area: `${line} L${DENSITY_WIDTH} ${DENSITY_HEIGHT} L0 ${DENSITY_HEIGHT} Z`,
  };
};

// Fine enough that a narrow forecast's peak still draws as a curve.
export const DISTRIBUTION_STEPS = 240;
export const DISTRIBUTION_HEIGHT = 88;
// How far the curve's ticks reach below it, toward the stops.
export const DISTRIBUTION_TICK = 4;
const DISTRIBUTION_MARGIN = 0.4;
const DISTRIBUTION_MIN_SPAN = 1 / 12;

// The stretch of time the area card's curve is sampled over: the 10th to
// 90th percentile and a margin either side, or up to the end of the timeline
// for a forecast still open there.
export const distributionWindow = (p10: number, p90: number) => {
  const open = isOpenEnded(p90);
  const end = open ? Math.max(TIMELINE_END, p10 + 1) : p90;
  const margin =
    DISTRIBUTION_MARGIN * Math.max(DISTRIBUTION_MIN_SPAN, end - p10);
  return { from: p10 - margin, to: open ? end : end + margin };
};

type DistributionLayout = {
  // Width of the block the stops sit in.
  width: number;
  // How far the curve runs on past the block on either side.
  bleed: number;
  // Centres of the "as early as" and "as late as" labels.
  earlyX: number;
  lateX: number;
};

// The area card's curve is on a scale of its own, not the lanes' axis: the
// 10th and 90th percentiles land above the two outer labels, and a forecast
// still open at the end of the timeline runs off the right edge instead.
// Coordinates are the SVG's, which starts `bleed` left of the block.
export const distributionCurve = (
  question: WorldQuestion,
  { width, bleed, earlyX, lateX }: DistributionLayout
) => {
  const { p10, p90, median } = question;
  const { from, to, values } = question.distribution;
  const open = isOpenEnded(p90);
  const fullWidth = width + 2 * bleed;
  const height = DISTRIBUTION_HEIGHT;
  const pxPerYear = open
    ? (width + bleed - earlyX) / (to - p10)
    : (lateX - earlyX) / Math.max(DISTRIBUTION_MIN_SPAN, p90 - p10);
  const x = (t: number) => bleed + earlyX + (t - p10) * pxPerYear;

  const times = values.map(
    (_, i) => from + ((to - from) * i) / (values.length - 1)
  );
  const xs = times.map(x);
  const inView = values.filter((_, i) => {
    const at = xs[i] as number;
    return at >= 0 && at <= fullWidth;
  });
  const peak = Math.max(...(inView.length ? inView : values));
  const y = (value: number) =>
    height - 1 - (peak > 0 ? value / peak : 0) * (height - 4);

  const first = values[0] ?? 0;
  const last = values[values.length - 1] ?? 0;
  const points: Point[] = [
    [Math.min(0, xs[0] ?? 0), y(first)],
    ...values.map((value, i): Point => [xs[i] as number, y(value)]),
    [Math.max(fullWidth, xs[xs.length - 1] ?? 0), y(last)],
  ];
  const line = toPath(points);
  const tick = (t: number) => ({
    x: x(t),
    y: y(interpolate(t, times, values)),
  });

  return {
    fullWidth,
    line,
    area: `${line} L${fullWidth} ${height} L0 ${height} Z`,
    medianX: Math.min(x(median), fullWidth - 1),
    early: tick(p10),
    late: open ? null : tick(p90),
  };
};
