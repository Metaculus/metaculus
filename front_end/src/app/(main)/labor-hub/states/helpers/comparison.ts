import { type StateForecast } from "./fetch_state_forecasts";
import { type ChangeValue, toChange } from "./levels";
import { STATES } from "../data/states";

export const US_REGION = "United States";

export type Comparison = {
  region: string;
  label: string;
  /** For narrow charts: "US", "VA". */
  short: string;
  change: ChangeValue;
  isUs: boolean;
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

/**
 * The other places forecasting the same thing, as the chart compares them:
 * the US first, then the other states, biggest drop first.
 */
export function comparisonsFor(
  forecast: StateForecast,
  stateName: string,
  usLabel: string
): Comparison[] {
  const own = forecast.regionLabel ?? stateName;
  const us: Comparison[] = [];
  const others: Comparison[] = [];

  for (const { region, value, history } of forecast.regions) {
    if (region === own) continue;
    const change = asChange(value, forecast, history?.level2025 ?? null);
    if (!change) continue;
    if (region === US_REGION) {
      us.push({ region, label: usLabel, short: usLabel, change, isUs: true });
    } else {
      const code = STATES.find((state) => state.name === region)?.code;
      others.push({
        region,
        label: region,
        short: code ?? region,
        change,
        isUs: false,
      });
    }
  }
  others.sort((a, b) => a.change.median - b.change.median);
  return [...us, ...others];
}
