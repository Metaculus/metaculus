import { describe, expect, it } from "bun:test";

import { type ForecastHistory } from "../../data/history";
import { comparisonsFor } from "../comparison";
import { type StateForecast } from "../fetch_state_forecasts";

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
    { region: "Vermont", value: value(-1), history: null, url: "/vt" },
    { region: "United States", value: value(1), history: null, url: "/us" },
    { region: "Virginia", value: value(-5), history: null, url: "/va" },
    { region: "New York", value: null, history: null, url: "/ny" },
  ],
  url: "/m",
};

describe("comparisonsFor", () => {
  it("puts the US first, then the other states from the biggest drop", () => {
    const rows = comparisonsFor(base, "Maine", "US");
    expect(rows.map((row) => [row.label, row.short])).toEqual([
      ["US", "US"],
      ["Virginia", "VA"],
      ["Vermont", "VT"],
    ]);
    expect(rows[0]?.isUs).toBe(true);
  });

  it("turns weeks into % change against each region's own 2025 level", () => {
    const rows = comparisonsFor(
      {
        ...base,
        unit: "weeks",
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
    expect(rows).toHaveLength(1);
    expect(rows[0]?.change).toEqual({ median: -25, lower: -50, upper: 0 });
  });

  it("leaves out the state itself and anything without a forecast", () => {
    const rows = comparisonsFor({ ...base, regions: [] }, "Maine", "US");
    expect(rows).toEqual([]);
  });
});
