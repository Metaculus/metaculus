import { type StateSlug } from "./states";

/** Which way a factor pushes the forecast: higher, lower, or less certain. */
export type KeyFactorDirection = "up" | "down" | "uncertain";

/** How hard it pushes: fills the gauge's ring a third, two thirds or whole. */
export type KeyFactorStrength = "low" | "medium" | "high";

export type StateKeyFactor = {
  /** One sentence, under about 15 words. */
  text: string;
  direction: KeyFactorDirection;
  strength?: KeyFactorStrength;
};

/**
 * What's driving each forecast, by state (each state sees only its own), then
 * forecast key: 4–5 factors, most important first. Christian writes them from
 * the Pros' comments. English only, like the rest of the editorial copy.
 *
 * Forecast keys: young-worker-hires, nonfarm-employment,
 * office-admin-employment, unemployment-insurance-weeks, and each state's own
 * keys in states.ts.
 */
export const KEY_FACTORS: Partial<
  Record<StateSlug, Partial<Record<string, StateKeyFactor[]>>>
> = {};
