import { linearPosition } from "./forecast";
import { QuestionKind, WorldQuestion } from "../data/questions";

export const CHART_WIDTH = 360;
export const CHART_HEIGHT = 180;
export const HALF_SHARE = 0.5;
export const LATE_SHARE = 0.75;
// The overview copy spells this count out ("Ten forecasts…").
export const PAIRS_IN_COPY = 10;

export const BRACKET_SHARES = [0.25, HALF_SHARE, LATE_SHARE];

type Point = [number, number];

// One step per forecast crossing 50%, placed mid-way through that year.
const buildSteps = (questions: WorldQuestion[], kind: QuestionKind) => {
  const ofKind = questions.filter((q) => q.kind === kind);
  const total = Math.max(1, ofKind.length);
  const crossings = ofKind
    .flatMap((question) =>
      question.firstLikelyYear == null
        ? []
        : [{ question, year: question.firstLikelyYear }]
    )
    .sort((a, b) => a.year - b.year || a.question.median - b.question.median);

  const points: Point[] = [[0, CHART_HEIGHT]];
  crossings.forEach(({ year }, i) => {
    const x = linearPosition(year + 0.5) * CHART_WIDTH;
    points.push(
      [x, CHART_HEIGHT - (i / total) * CHART_HEIGHT],
      [x, CHART_HEIGHT - ((i + 1) / total) * CHART_HEIGHT]
    );
  });
  points.push([CHART_WIDTH, (points[points.length - 1] as Point)[1]]);

  // The year this kind's line reaches `share` of its height, or null when
  // not that many of its forecasts cross by the end of the chart.
  const yearAt = (share: number) =>
    crossings[Math.ceil(total * share) - 1]?.year ?? null;

  return { points, yearAt };
};

const toPath = (points: Point[]) =>
  "M" + points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" L");

// The wait from the capability line to the adoption line at one height. x1
// and x2 are fractions of the chart width, y is in chart units.
export type OverviewBracket = {
  share: number;
  years: number;
  x1: number;
  x2: number;
  y: number;
};

// A capability counts as paired when its adoption question is on the page too.
export const countOverviewPairs = (questions: WorldQuestion[]) => {
  const ids = new Set(questions.map((question) => question.id));
  return questions.filter(
    (question) => question.pairId && ids.has(question.pairId)
  ).length;
};

export type OverviewChartData = ReturnType<typeof buildOverviewChart>;

export const buildOverviewChart = (questions: WorldQuestion[]) => {
  const capability = buildSteps(questions, "cap");
  const adoption = buildSteps(questions, "use");
  const brackets = BRACKET_SHARES.flatMap((share): OverviewBracket[] => {
    const from = capability.yearAt(share);
    const to = adoption.yearAt(share);
    if (from == null || to == null || to <= from) return [];
    return [
      {
        share,
        years: to - from,
        x1: linearPosition(from + 0.5),
        x2: linearPosition(to + 0.5),
        y: CHART_HEIGHT * (1 - share),
      },
    ];
  });
  return {
    capabilityPath: toPath(capability.points),
    adoptionPath: toPath(adoption.points),
    bandPath: `${toPath(capability.points)} L${[...adoption.points]
      .reverse()
      .map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(" L")} Z`,
    brackets,
  };
};
