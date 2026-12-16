import { type StateForecast } from "./fetch_state_forecasts";
import { type ChangeValue, toChange } from "./levels";
import { type RankingRow } from "../components/range_ranking";

export const US_REGION = "United States";

export type ComparisonRows = {
  state: RankingRow | null;
  us: RankingRow | null;
  /** The other states, biggest drop first. */
  others: RankingRow[];
};

function asChange(
  value: StateForecast["value"],
  forecast: StateForecast,
  level2025: number | null
): ChangeValue | null {
  if (!value) return null;
  if (forecast.unit === "percent") {
    return { median: value.median, lower: value.lower, upper: value.upper };
  }
  return toChange(value, forecast.unit, level2025);
}

/** The state's own row, the US row and the other states' rows of one forecast. */
export function comparisonRows(
  forecast: StateForecast,
  stateName: string,
  usLabel: string
): ComparisonRows {
  const stateRegion = forecast.regionLabel ?? stateName;
  const ownChange = asChange(
    forecast.value,
    forecast,
    forecast.history?.level2025 ?? null
  );
  const state: RankingRow | null = ownChange
    ? {
        region: stateRegion,
        label: stateRegion,
        change: ownChange,
        kind: "state",
      }
    : null;

  let us: RankingRow | null = null;
  const others: RankingRow[] = [];
  for (const region of forecast.regions) {
    if (region.region === stateRegion) continue;
    const change = asChange(
      region.value,
      forecast,
      region.history?.level2025 ?? null
    );
    if (!change) continue;
    if (region.region === US_REGION) {
      us = { region: region.region, label: usLabel, change, kind: "us" };
    } else {
      others.push({
        region: region.region,
        label: region.region,
        change,
        kind: "other",
      });
    }
  }
  others.sort((a, b) => a.change.median - b.change.median);

  return { state, us, others };
}
