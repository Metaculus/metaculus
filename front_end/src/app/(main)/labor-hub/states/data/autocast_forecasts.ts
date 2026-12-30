import { type StateSlug } from "./states";

type AutocastForecastBase = {
  /** Short and plain, e.g. "New York City". A long one is cut in its pill; the tooltip has it whole. */
  label: string;
  /** The public Autocast question Christian sends. */
  url: string;
  /** When Christian took the value, YYYY-MM-DD. Not shown yet. */
  asOf?: string;
};

export type AutocastForecast = AutocastForecastBase &
  (
    | {
        type: "percentChange";
        /** Median % change, e.g. -11.2. */
        median: number;
        /** Likely range, % change. Only in the pill's tooltip. */
        lower?: number;
        upper?: number;
      }
    | {
        type: "probability";
        /** 0–100. */
        probability: number;
      }
  );

/**
 * Autocast's AI forecasts under each card, by state (each state sees only its
 * own), then forecast key, the same keys as KEY_FACTORS. Christian runs them,
 * makes them public and sends label, URL and value. English only, like the
 * rest of the editorial copy. A card with none shows no AI section.
 */
export const AUTOCAST_FORECASTS: Partial<
  Record<StateSlug, Partial<Record<string, AutocastForecast[]>>>
> = {};
