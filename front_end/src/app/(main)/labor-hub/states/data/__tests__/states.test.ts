import { STATE_HISTORY } from "../history";
import {
  ALL_STATE_POST_IDS,
  getStateBySlug,
  getTopForecasts,
  STATES,
  type StateConfig,
} from "../states";

describe("STATES", () => {
  it("has a unique slug and unemployment question per state", () => {
    expect(new Set(STATES.map((s) => s.slug)).size).toBe(STATES.length);
    expect(new Set(STATES.map((s) => s.unemploymentPostId)).size).toBe(
      STATES.length
    );
  });

  it("collects every post the pages need", () => {
    for (const state of STATES) {
      for (const forecast of [
        ...getTopForecasts(state),
        ...state.ownForecasts,
      ]) {
        expect(ALL_STATE_POST_IDS).toContain(forecast.postId);
      }
    }
  });
});

describe("getTopForecasts", () => {
  it("puts the shared questions under the state's region, then unemployment insurance", () => {
    const maine = getStateBySlug("maine") as StateConfig;
    const top = getTopForecasts(maine);

    expect(top.map((f) => f.key)).toEqual([
      "young-worker-hires",
      "nonfarm-employment",
      "office-admin-employment",
      "unemployment-insurance-weeks",
    ]);
    expect(top.slice(0, 3).every((f) => f.regionLabel === "Maine")).toBe(true);
    expect(top[3]?.postId).toBe(maine.unemploymentPostId);
  });

  it("merges a state's copy into its top forecasts", () => {
    const maine = getStateBySlug("maine") as StateConfig;
    const top = getTopForecasts({
      ...maine,
      topEditorial: { "nonfarm-employment": { informs: "Sample." } },
    });

    expect(top[1]).toMatchObject({ informs: "Sample." });
    expect(top[0]?.informs).toBeUndefined();
  });
});

describe("STATE_HISTORY", () => {
  const shown = new Set(
    STATES.flatMap((state) =>
      [...getTopForecasts(state), ...state.ownForecasts].map(
        (forecast) => `${forecast.regionLabel ?? state.name}/${forecast.key}`
      )
    )
  );

  it("has history for every forecast a state page shows", () => {
    for (const pair of shown) {
      const [region, key] = pair.split("/") as [string, string];
      expect(STATE_HISTORY[region]?.[key]).toBeDefined();
    }
  });

  it("only holds regions and keys that match a forecast", () => {
    const sharedKeys = new Set(
      getTopForecasts(STATES[0] as StateConfig)
        .slice(0, 3)
        .map((forecast) => forecast.key)
    );
    const unknown = Object.entries(STATE_HISTORY).flatMap(([region, entries]) =>
      Object.keys(entries ?? {}).filter(
        (key) =>
          !shown.has(`${region}/${key}`) &&
          !(
            region === "United States" &&
            (sharedKeys.has(key) || key === "business-ai-use")
          )
      )
    );
    expect(unknown).toEqual([]);
  });
});
