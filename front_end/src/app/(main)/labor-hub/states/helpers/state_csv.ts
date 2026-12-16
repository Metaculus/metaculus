import {
  type RegionValue,
  type StateForecast,
  type StatePageData,
} from "./fetch_state_forecasts";
import { percentChangeToLevel } from "./levels";
import { type ForecastUnit, type StateConfig } from "../data/states";

const UNIT_LABELS: Record<ForecastUnit, string> = {
  percentChange: "% change from 2025",
  percent: "%",
  weeks: "weeks per month",
};

const HEADER = [
  "State",
  "Forecast",
  "Region",
  "Target year",
  "Unit",
  "Lower quartile",
  "Median",
  "Upper quartile",
  "2025 level",
  "Median as a level",
  "Level unit",
  "Forecasters",
  "Updated",
  "Question URL",
  "Data source",
];

function escapeCell(cell: string | number | null | undefined): string {
  if (cell == null) return "";
  const text = typeof cell === "number" ? String(round(cell)) : cell;
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

type CsvRegion = Omit<RegionValue, "url"> & { url: string | null };

function formatDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

/** One row per forecast for the state, plus one per other region of a shared question. */
export function buildStateCsv(
  state: StateConfig,
  data: StatePageData,
  appUrl: string
): string {
  const rows: (string | number | null | undefined)[][] = [HEADER];

  for (const forecast of [...data.top, ...data.own]) {
    const regions: CsvRegion[] =
      forecast.regions.length > 0
        ? [
            ...forecast.regions.filter(
              (r) => r.region === forecast.regionLabel
            ),
            ...forecast.regions.filter(
              (r) => r.region !== forecast.regionLabel
            ),
          ]
        : [
            {
              region: state.name,
              value: forecast.value,
              history: forecast.history,
              url: forecast.url,
            },
          ];

    for (const region of regions) {
      rows.push(row(state, forecast, region, appUrl));
    }
  }

  return rows.map((cells) => cells.map(escapeCell).join(",")).join("\n");
}

function row(
  state: StateConfig,
  forecast: StateForecast,
  { region, value, history, url }: CsvRegion,
  appUrl: string
) {
  const level2025 = history?.level2025;
  return [
    state.name,
    forecast.title,
    region,
    forecast.targetYear,
    UNIT_LABELS[forecast.unit],
    value?.lower,
    value?.median,
    value?.upper,
    level2025,
    forecast.unit === "percentChange"
      ? percentChangeToLevel(level2025, value?.median)
      : null,
    history?.unit,
    value?.forecasterCount,
    value ? formatDate(value.updatedAt) : null,
    url ? `${appUrl}${url}` : null,
    history ? history.source.url : null,
  ];
}
