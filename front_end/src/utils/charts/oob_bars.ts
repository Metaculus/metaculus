import { Tuple } from "victory";

import { QuestionType } from "@/types/question";

// Both in units of the question's range, which spans [0, 1] on the x axis.
export const OOB_BAR_WIDTH = 0.05;
const OOB_BAR_GAP = 0.01;
const OOB_GUTTER = OOB_BAR_WIDTH + OOB_BAR_GAP;

export const OOB_BAR_CENTER = {
  lower: -OOB_BAR_GAP - OOB_BAR_WIDTH / 2,
  upper: 1 + OOB_BAR_GAP + OOB_BAR_WIDTH / 2,
} as const;

export type OobSide = keyof typeof OOB_BAR_CENTER;

export type OobBar = {
  side: OobSide;
  x0: number;
  x1: number;
  mass: number;
  height: number;
};

type BoundedQuestion = {
  type: QuestionType;
  open_lower_bound?: boolean | null;
  open_upper_bound?: boolean | null;
};

/**
 * Bars for the probability mass outside the bounds of a numeric or date
 * question. The pdf is drawn from the per-bin pmf, so dividing the mass by the
 * number of bins the bar spans makes bar and curve areas comparable.
 */
export function getOobBars(pmf: number[], question: BoundedQuestion): OobBar[] {
  const inboundBinCount = pmf.length - 2;
  if (question.type === QuestionType.Discrete || inboundBinCount <= 0) {
    return [];
  }
  const sides: Array<
    [OobSide, boolean | null | undefined, number | undefined]
  > = [
    ["lower", question.open_lower_bound, pmf.at(0)],
    ["upper", question.open_upper_bound, pmf.at(-1)],
  ];
  return sides.flatMap(([side, isOpen, mass]) =>
    isOpen && mass && mass > 0
      ? {
          side,
          x0: OOB_BAR_CENTER[side] - OOB_BAR_WIDTH / 2,
          x1: OOB_BAR_CENTER[side] + OOB_BAR_WIDTH / 2,
          mass,
          height: mass / (OOB_BAR_WIDTH * inboundBinCount),
        }
      : []
  );
}

/**
 * Widens an x domain to make room for the bars. On a shared (group) domain both
 * sides are always widened, so that the rows of the group stay aligned.
 */
export function addOobGutters(
  domain: Tuple<number>,
  question: BoundedQuestion,
  { isSharedDomain = false }: { isSharedDomain?: boolean } = {}
): Tuple<number> {
  const gutter = OOB_GUTTER * (domain[1] - domain[0]);
  return [
    domain[0] - (isSharedDomain || question.open_lower_bound ? gutter : 0),
    domain[1] + (isSharedDomain || question.open_upper_bound ? gutter : 0),
  ];
}

export function getOobSide(x: number): OobSide | null {
  if (x < 0) return "lower";
  if (x > 1) return "upper";
  return null;
}

/**
 * Quartiles that fall outside the bounds come back clamped to 0 or 1, in which
 * case the bar holding them is returned.
 */
export function findQuartileOobBar(
  quartile: number,
  bars: OobBar[]
): OobBar | undefined {
  if (quartile > 0 && quartile < 1) return undefined;
  const side: OobSide = quartile <= 0 ? "lower" : "upper";
  return bars.find((bar) => bar.side === side);
}

export function formatOobMass(mass: number): string {
  const percent = mass * 100;
  return `${percent.toFixed(percent < 9.95 || percent >= 99.5 ? 1 : 0)}%`;
}
