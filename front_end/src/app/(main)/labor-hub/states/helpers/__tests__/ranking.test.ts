import { describe, expect, it } from "bun:test";

import { type ForecastHistory } from "../../data/history";
import { type StateForecast } from "../fetch_state_forecasts";
import { comparisonRows } from "../ranking";

const value = (median: number) => ({
  median,
  lower: median - 2,
  upper: median + 2,
  forecasterCount: 3,
  updatedAt: 0,
});

const history = (level2025: number): ForecastHistory => ({
  unit: "weeks",
  levels: {},
  level2025,
  source: { name: "Sample", url: "https://example.org", retrieved: "" },
});

const base: StateForecast = {
  key: "nonfarm-employment",
  postId: 1,
  regionLabel: "Maine",
  title: "Nonfarm",
  heading: "Nonfarm",
  shortTitle: "Nonfarm",
  source: "Sample",
  unit: "percentChange",
  targetYear: 2030,
  value: value(-2),
  history: null,
  regions: [
    { region: "Maine", value: value(-2), history: null, url: "/m" },
    { region: "United States", value: value(1), history: null, url: "/us" },
    { region: "Vermont", value: value(-1), history: null, url: "/vt" },
    { region: "Virginia", value: value(-5), history: null, url: "/va" },
    { region: "New York", value: null, history: null, url: "/ny" },
  ],
  url: "/m",
};

describe("comparisonRows", () => {
  it("splits the state, the US and the other states, biggest drop first", () => {
    const rows = comparisonRows(base, "Maine", "US");
    expect(rows.state?.change.median).toBe(-2);
    expect(rows.us).toMatchObject({ label: "US", kind: "us" });
    expect(rows.others.map((row) => row.region)).toEqual([
      "Virginia",
      "Vermont",
    ]);
  });

  it("turns weeks into % change against each region's own 2025 level", () => {
    const rows = comparisonRows(
      {
        ...base,
        unit: "weeks",
        value: { ...value(150), lower: 100, upper: 200 },
        history: history(100),
        regions: [
          {
            region: "Vermont",
            value: { ...value(30), lower: 20, upper: 40 },
            history: history(40),
            url: "/vt",
          },
          { region: "Virginia", value: value(50), history: null, url: "/va" },
        ],
      },
      "Maine",
      "US"
    );
    expect(rows.state?.change).toEqual({ median: 50, lower: 0, upper: 100 });
    expect(rows.others).toHaveLength(1);
    expect(rows.others[0]?.change).toEqual({
      median: -25,
      lower: -50,
      upper: 0,
    });
  });

  it("keeps shares as they are", () => {
    const rows = comparisonRows(
      { ...base, unit: "percent", value: value(34.6), regions: [] },
      "Maine",
      "US"
    );
    expect(rows.state?.change.median).toBe(34.6);
    expect(rows.us).toBeNull();
  });

  it("has no state row while the forecast is hidden", () => {
    const rows = comparisonRows({ ...base, value: null }, "Maine", "US");
    expect(rows.state).toBeNull();
    expect(rows.others).toHaveLength(2);
  });
});
