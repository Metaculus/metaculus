import { type ForecastHistory } from "../../data/history";
import { getStateBySlug, type StateConfig } from "../../data/states";
import { type StatePageData } from "../fetch_state_forecasts";
import { buildStateCsv } from "../state_csv";

const maine = getStateBySlug("maine") as StateConfig;

const value = (median: number) => ({
  median,
  lower: median - 4,
  upper: median + 4,
  forecasterCount: 2,
  updatedAt: Date.UTC(2026, 11, 19) / 1000,
});

const history = (level2025: number | null): ForecastHistory => ({
  unit: "jobs",
  levels: {},
  level2025,
  source: {
    name: "Sample",
    url: "https://example.org/source",
    retrieved: "2026-12-16",
  },
});

const data: StatePageData = {
  top: [
    {
      key: "nonfarm-employment",
      postId: 46714,
      regionLabel: "Maine",
      title: "Total nonfarm employment",
      heading: "Total nonfarm employment, % change 2025→2030",
      shortTitle: "Nonfarm employment",
      source: "BLS CES, annual averages",
      unit: "percentChange",
      targetYear: 2030,
      value: value(-2),
      history: history(650000),
      regions: [
        {
          region: "United States",
          value: value(-1),
          history: history(null),
          url: "/questions/46714/?sub-question=1",
        },
        {
          region: "Maine",
          value: value(-2),
          history: history(650000),
          url: "/questions/46714/?sub-question=2",
        },
      ],
      url: "/questions/46714/?sub-question=2",
    },
  ],
  own: [
    {
      key: "registered-nurses",
      postId: 46675,
      title: "Registered nurse employment, ages 22+",
      heading: "Registered nurse employment",
      shortTitle: "Registered nurses",
      source: "BLS OEWS, May of each year",
      unit: "percentChange",
      targetYear: 2030,
      value: null,
      history: null,
      regions: [],
      url: null,
    },
  ],
  updatedAt: null,
};

describe("buildStateCsv", () => {
  const lines = buildStateCsv(maine, data, "https://example.org").split("\n");

  it("lists the state's own row first, with its level and source", () => {
    expect(lines[1]).toBe(
      "Maine,Total nonfarm employment,Maine,2030,% change from 2025,-6,-2,2,650000,637000,jobs,2,2026-12-19,https://example.org/questions/46714/?sub-question=2,https://example.org/source"
    );
  });

  it("follows with the other regions, each with its own link", () => {
    const cells = lines[2]?.split(",") ?? [];
    expect(cells[2]).toBe("United States");
    expect(cells[8]).toBe("");
    expect(cells[9]).toBe("");
    expect(cells[13]).toBe(
      "https://example.org/questions/46714/?sub-question=1"
    );
  });

  it("quotes cells with commas and leaves hidden forecasts blank", () => {
    expect(lines[3]).toBe(
      'Maine,"Registered nurse employment, ages 22+",Maine,2030,% change from 2025,,,,,,,,,,'
    );
  });

  it("keeps the state's row when only other regions came back", () => {
    const partial: StatePageData = {
      top: [
        {
          key: "unemployment-insurance-weeks",
          postId: 45841,
          regionLabel: "Maine",
          title: "Weeks of unemployment insurance paid per month",
          heading:
            "Unemployment insurance, weeks of benefits paid per month in 2029",
          shortTitle: "Unemployment insurance",
          source: "US Department of Labor (ETA 5159), monthly average",
          unit: "weeks",
          targetYear: 2029,
          value: null,
          history: history(25582.67),
          regions: [
            {
              region: "Vermont",
              value: value(12000),
              history: history(11850.92),
              url: "/questions/46267/",
            },
          ],
          url: null,
        },
      ],
      own: [],
      updatedAt: null,
    };
    const rows = buildStateCsv(maine, partial, "https://example.org")
      .split("\n")
      .map((line) => line.split(","));

    expect(rows.map((cells) => cells[2])).toEqual([
      "Region",
      "Maine",
      "Vermont",
    ]);
    expect(rows[1]?.slice(5, 9)).toEqual(["", "", "", "25582.67"]);
  });
});
