import {
  HERO_PHONE_QUESTION_IDS,
  QuestionKind,
  WorldQuestion,
} from "../data/questions";

export const YEAR_MIN = 2026;
export const YEAR_MAX = 2050;
// Every timeline stops at the end of YEAR_MAX.
export const TIMELINE_END = YEAR_MAX + 1;
export const YEAR_LABELS = [2028, 2030, 2032, 2035, 2040, 2045, 2050];
export const YEAR_LABELS_SHORT = [2030, 2040, 2050];
// Density charts sample this many steps from YEAR_MIN to the end of YEAR_MAX.
export const DENSITY_STEPS = 180;
export const LIKELY_THRESHOLD = 0.5;

const SCALE_POWER = 0.66;
const HERO_PHONE_RULE_GROUPS = 3;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const SECONDS_PER_YEAR = 365.25 * 24 * 60 * 60;
const YEAR_MIN_TIMESTAMP = Date.UTC(YEAR_MIN, 0, 1) / 1000;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// Years count as equally long, which keeps each year's end within a day of
// the calendar.
export const yearToTimestamp = (year: number) =>
  YEAR_MIN_TIMESTAMP + (year - YEAR_MIN) * SECONDS_PER_YEAR;

export const timestampToYear = (timestamp: number) =>
  YEAR_MIN + (timestamp - YEAR_MIN_TIMESTAMP) / SECONDS_PER_YEAR;

// Linear interpolation through sorted breakpoints.
export const interpolate = (value: number, from: number[], to: number[]) => {
  const n = from.length;
  const first = from[0] as number;
  const last = from[n - 1] as number;
  if (value <= first) return to[0] as number;
  if (value >= last) return to[n - 1] as number;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if ((from[mid] as number) < value) lo = mid;
    else hi = mid;
  }
  const i = lo;
  const a = from[i] as number;
  const b = from[i + 1] as number;
  const ya = to[i] as number;
  const yb = to[i + 1] as number;
  return a === b ? ya : ya + ((yb - ya) * (value - a)) / (b - a);
};

// The hero's scale, from today on: near years are stretched and far years
// compressed.
export const timelinePosition = (t: number, today: number) =>
  Math.pow(clamp01((t - today) / (TIMELINE_END - today)), SCALE_POWER);

// Today as a fractional year, to the UTC day. The hero's line is in the
// server's HTML, so the server and the browser have to arrive at the same
// number.
export const todayToTheDay = () => {
  const now = Date.now();
  const year = new Date(now).getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const elapsed = Math.floor((now - start) / MS_PER_DAY) * MS_PER_DAY;
  return Math.max(
    YEAR_MIN,
    year + elapsed / (Date.UTC(year + 1, 0, 1) - start)
  );
};

export const linearPosition = (t: number) =>
  clamp01((t - YEAR_MIN) / (TIMELINE_END - YEAR_MIN));

// A span of years, e.g. "2029" or "2029–34".
export const yearRange = (from: number, to: number) =>
  from === to ? String(from) : `${from}–${String(to).slice(2)}`;

export type Point = [number, number];

export const toPath = (points: Point[]) =>
  "M" + points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" L");

export const medianDate = (median: number) =>
  new Date(Date.UTC(Math.floor(median), Math.floor((median % 1) * 12), 1));

export const sortByMedian = (questions: WorldQuestion[]) =>
  [...questions].sort((a, b) => a.median - b.median);

export type MilestoneGroup = {
  kind: QuestionKind;
  milestones: WorldQuestion[];
};

// Equal-count groups along the sorted medians, with each boundary nudged to
// the widest neighbouring gap.
const groupMilestones = (
  questions: WorldQuestion[],
  kind: QuestionKind,
  maxGroups: number
): MilestoneGroup[] => {
  const sorted = sortByMedian(questions.filter((q) => q.kind === kind));
  if (!sorted.length) return [];

  const count = Math.min(maxGroups, Math.max(1, Math.round(sorted.length / 3)));
  const size = sorted.length / count;
  const cuts: number[] = [];
  for (let c = 1; c < count; c++) {
    const ideal = Math.round(c * size);
    const prev = cuts.length ? (cuts[cuts.length - 1] as number) : 0;
    let best = ideal;
    let bestGap = -1;
    for (
      let j = Math.max(prev + 2, ideal - 1);
      j <= Math.min(sorted.length - 2, ideal + 1);
      j++
    ) {
      if (cuts.includes(j)) continue;
      const gap =
        (sorted[j] as WorldQuestion).median -
        (sorted[j - 1] as WorldQuestion).median;
      if (gap > bestGap) {
        bestGap = gap;
        best = j;
      }
    }
    if (bestGap < 0) {
      best = Math.max(prev + 2, Math.min(sorted.length - 2, ideal));
    }
    cuts.push(best);
  }

  const groups: MilestoneGroup[] = [];
  let start = 0;
  [...cuts.sort((a, b) => a - b), sorted.length].forEach((end) => {
    const milestones = sorted.slice(start, end);
    if (milestones.length) groups.push({ kind, milestones });
    start = end;
  });
  return groups;
};

export const buildMilestoneGroups = (
  questions: WorldQuestion[],
  maxGroupsPerKind: number
): MilestoneGroup[] => [
  ...groupMilestones(questions, "cap", maxGroupsPerKind),
  ...groupMilestones(questions, "use", maxGroupsPerKind),
];

// The phone hero's pages, in date order: the hand-set sample, less any id
// missing from the data, or when none of it is in the data the first forecast
// of each group.
export const heroPhoneMilestones = (questions: WorldQuestion[]) => {
  const sample = questions.filter((q) =>
    HERO_PHONE_QUESTION_IDS.includes(q.id)
  );
  return sortByMedian(
    sample.length
      ? sample
      : buildMilestoneGroups(questions, HERO_PHONE_RULE_GROUPS).flatMap(
          (group) => group.milestones.slice(0, 1)
        )
  );
};
