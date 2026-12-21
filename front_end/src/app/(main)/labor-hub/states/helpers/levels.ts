import { type ForecastHistory } from "../data/history";
import { type ForecastUnit } from "../data/states";

export const BASE_YEAR = 2025;

export type ChangeValue = {
  median: number;
  lower: number | null;
  upper: number | null;
};

type QuartileValue = ChangeValue;

/** A % change from 2025 expressed as a level, e.g. -14% of 74,620 jobs. */
export function percentChangeToLevel(
  level2025: number | null | undefined,
  percentChange: number | null | undefined
): number | null {
  if (level2025 == null || percentChange == null) return null;
  return level2025 * (1 + percentChange / 100);
}

/**
 * The forecast as a % change from 2025. Weeks of unemployment insurance are
 * compared with the region's own 2025 level; share questions have no change.
 */
export function toChange(
  value: QuartileValue | null,
  unit: ForecastUnit,
  level2025: number | null | undefined
): ChangeValue | null {
  if (!value) return null;
  if (unit === "percentChange") return value;
  if (unit !== "weeks" || !level2025) return null;
  const change = (x: number | null) =>
    x == null ? null : (x / level2025 - 1) * 100;
  return {
    median: (value.median / level2025 - 1) * 100,
    lower: change(value.lower),
    upper: change(value.upper),
  };
}

/**
 * The government projection's % change from 2025 to `year`, compounding the
 * projection's own yearly rate. Projection bases count jobs differently from
 * the question's source (self-employed, annual averages), so only the rate
 * carries over.
 */
export function projectedPercentChange(
  projection: ForecastHistory["projection"],
  year: number
): number | null {
  if (!projection || projection.baseLevel <= 0) return null;
  const span = projection.targetYear - projection.baseYear;
  if (span <= 0) return null;
  const yearlyRate =
    (projection.targetLevel / projection.baseLevel) ** (1 / span);
  return (yearlyRate ** (year - BASE_YEAR) - 1) * 100;
}

/** Forecast levels are rounded (to 10s, or 100s from 50,000); the 2025 base stays exact. */
export function roundLevel(level: number): number {
  const step = Math.abs(level) >= 50000 ? 100 : 10;
  return Math.round(level / step) * step;
}

/**
 * Which way to describe a level's move from 2025, judged on the numbers as
 * shown: "flat" when the shown change is 0 or rounding puts the shown level
 * on the other side of the shown base (+0.03% of 74,620 shows 74,600).
 */
export function levelDirection(
  shownChange: number,
  shownLevel: number,
  shownBase: number
): "up" | "down" | "flat" {
  if (shownChange > 0 && shownLevel > shownBase) return "up";
  if (shownChange < 0 && shownLevel < shownBase) return "down";
  return "flat";
}

/** Evenly spaced round ticks covering [min, max], about `count` steps. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    const pad = Math.abs(min) || 1;
    min -= pad;
    max += pad;
  }
  const rough = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ??
    10 * magnitude;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let tick = start; tick <= end + step / 2; tick += step) {
    ticks.push(Number(tick.toFixed(10)));
  }
  return ticks;
}

/**
 * The axis's extent for `ticks` over [min, max]: the outer ticks, except
 * where one lies over half a step past the data, which would leave an empty
 * band (Maine's unemployment chart floored at −200%). That end stops a
 * quarter step past the data instead, and its tick is not drawn.
 */
export function tickDomain(
  ticks: number[],
  min: number,
  max: number
): [number, number] {
  const first = ticks[0] ?? min;
  const last = ticks.at(-1) ?? max;
  const step = ticks.length > 1 ? (ticks[1] ?? first) - first : 1;
  return [
    min - first > step / 2 ? min - step / 4 : first,
    last - max > step / 2 ? max + step / 4 : last,
  ];
}

/** Yearly history as % change against the 2025 level, from `fromYear` to 2025. */
export function historyAsChange(
  history: ForecastHistory | null,
  fromYear: number
): { year: number; value: number; level: number }[] {
  const base = history?.level2025;
  if (!history || !base) return [];
  return Object.entries(history.levels)
    .map(([year, level]) => ({ year: Number(year), level }))
    .filter(({ year }) => year >= fromYear && year <= BASE_YEAR)
    .sort((a, b) => a.year - b.year)
    .map(({ year, level }) => ({
      year,
      level,
      value: (level / base - 1) * 100,
    }));
}
