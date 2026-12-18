import { MilestoneGroup, timelinePosition, YEAR_LABELS } from "./forecast";
import { QuestionKind, WorldQuestion } from "../data/questions";

// From the line to the nearest resting card on each side.
export const STEM_BASE = { cap: 44, use: 60 };
// How far the band's hover area reaches from the line on each side.
export const HOVER_REACH = { cap: 41, use: 57 };
// From the hover area to the floating card.
export const FLOAT_GAP = 8;
// Where the floating card's stem stops short of the line, at the end of the
// enlarged mark.
export const FLOAT_STEM_END = 30;
// What the resting cards and their dots fade to behind the floating card or
// a card that is hovered.
export const CARD_FADE = 0.4;
export const DOT_FADE = 0.3;
const MAX_CARDS_PER_SIDE = 4;
export const STEP_DEFAULT = 36;
// Milestones that Page Up and Page Down move by.
export const PAGE_KEY_STEP = 5;

const CARD_MAX_WIDTH = 262;
const CARD_MIN_WIDTH = 200;
const CARD_GAP = 12;
const STEP_MIN = 16;
const STEP_MAX = 72;
// Marks of one kind are never closer than MARK_GAP on a band at least
// MARK_GAP_FULL_AT wide; narrower bands scale it down, to MARK_GAP_MIN.
const MARK_GAP = 14;
const MARK_GAP_MIN = 8;
const MARK_GAP_FULL_AT = 1200;
const MARK_WIDTH = 3;
const YEAR_LABEL_MIN_GAP = 36;

const KINDS: QuestionKind[] = ["cap", "use"];

export const percent = (fraction: number) => `${(fraction * 100).toFixed(2)}%`;

// As many resting cards a side as fit without one going under its floor.
export const cardsPerSide = (column: number) => {
  let count = MAX_CARDS_PER_SIDE;
  while (
    count > 1 &&
    (column - CARD_GAP * (count - 1)) / count < CARD_MIN_WIDTH
  ) {
    count--;
  }
  return count;
};

// Later cards step further from the line, by as much as the height the hero
// has to fill leaves free.
export const cardStep = (free: number, perSide: number) =>
  Math.floor(
    Math.max(
      STEP_MIN,
      Math.min(STEP_MAX, free / (2 * Math.max(1, perSide - 1)))
    )
  );

// Capabilities sit above the line and adoption below it, spread across the
// column; both sides follow the count of the fuller one.
export const placeCards = (
  groups: MilestoneGroup[],
  column: number,
  cardHeight: number,
  step: number
) => {
  const count = (kind: QuestionKind) =>
    groups.filter((group) => group.kind === kind).length;
  const perSide = Math.max(1, count("cap"), count("use"));
  const width = Math.min(
    CARD_MAX_WIDTH,
    (column - CARD_GAP * (perSide - 1)) / perSide
  );
  const gap =
    perSide > 1
      ? Math.max(CARD_GAP, (column - perSide * width) / (perSide - 1))
      : 0;
  const zoneHeight = cardHeight + (perSide - 1) * step;
  const lineY = zoneHeight + STEM_BASE.cap;
  const belowTop = lineY + STEM_BASE.use;
  const placed = { cap: 0, use: 0 };
  const cards = groups.map((group) => {
    const i = placed[group.kind]++;
    return {
      left: i * (width + gap),
      top:
        group.kind === "cap"
          ? zoneHeight - i * step - cardHeight
          : belowTop + i * step,
      order: i,
    };
  });
  return {
    perSide,
    width,
    cards,
    lineY,
    capBottom: zoneHeight,
    useTop: belowTop,
    height: belowTop + zoneHeight,
  };
};

// Where each forecast's mark sits on a band that starts at `todayX`: at its
// date, except that two marks of one kind keep a least distance so each can
// be found with a pointer, and none passes the band's right end. `sorted` is
// in date order.
export const markPositions = (
  sorted: WorldQuestion[],
  column: number,
  todayX: number,
  today: number
) => {
  const minGap = Math.max(
    MARK_GAP_MIN,
    Math.min(MARK_GAP, (MARK_GAP * column) / MARK_GAP_FULL_AT)
  );
  const positions = new Map<string, number>();
  KINDS.forEach((kind) => {
    const marks = sorted.filter((question) => question.kind === kind);
    let previous = -Infinity;
    const xs = marks.map((question) => {
      const dateX =
        todayX + timelinePosition(question.median, today) * (column - todayX);
      previous = Math.max(dateX, previous + minGap);
      return previous;
    });
    let next = column - MARK_WIDTH / 2 + minGap;
    for (let i = marks.length - 1; i >= 0; i--) {
      next = Math.min(xs[i] as number, next - minGap);
      positions.set((marks[i] as WorldQuestion).id, next);
    }
  });
  return positions;
};

// The band's year labels: those still ahead of today that do not crowd the
// label before them.
export const yearLabels = (column: number, todayX: number, today: number) => {
  let previous = -Infinity;
  return YEAR_LABELS.flatMap((year, i) => {
    const x = todayX + timelinePosition(year, today) * (column - todayX);
    if (year <= today || x - previous < YEAR_LABEL_MIN_GAP) return [];
    previous = x;
    return [{ year, x, last: i === YEAR_LABELS.length - 1 }];
  });
};

// The mark of `kind` nearest to x, or the nearest of any kind when there is
// none of that kind.
export const nearestMark = (
  sorted: WorldQuestion[],
  positions: Map<string, number>,
  kind: QuestionKind,
  x: number
) => {
  const nearest = (questions: WorldQuestion[]) =>
    questions.reduce<WorldQuestion | undefined>(
      (best, question) =>
        best &&
        Math.abs((positions.get(best.id) ?? 0) - x) <=
          Math.abs((positions.get(question.id) ?? 0) - x)
          ? best
          : question,
      undefined
    );
  return (
    nearest(sorted.filter((question) => question.kind === kind)) ??
    nearest(sorted)
  );
};

// Orthogonal connector from a card's edge to its mark on the line, with
// rounded corners at the horizontal jog.
export const stemPath = (x0: number, y0: number, x1: number, y1: number) => {
  const dx = x1 - x0;
  if (Math.abs(dx) < 1) return `M${x0} ${y0} V${y1}`;
  const mid = (y0 + y1) / 2;
  const dir = y1 > y0 ? 1 : -1;
  const r = Math.min(8, Math.abs(dx) / 2, Math.abs(y1 - y0) / 4);
  const sx = Math.sign(dx);
  return `M${x0} ${y0} V${mid - dir * r} Q${x0} ${mid} ${x0 + sx * r} ${mid} H${x1 - sx * r} Q${x1} ${mid} ${x1} ${mid + dir * r} V${y1}`;
};
