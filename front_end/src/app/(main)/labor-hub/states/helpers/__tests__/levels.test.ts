import {
  historyAsChange,
  levelDirection,
  niceTicks,
  percentChangeToLevel,
  projectedPercentChange,
  roundLevel,
  tickDomain,
  toChange,
} from "../levels";

describe("levelDirection", () => {
  it("follows the shown change when the shown numbers agree", () => {
    expect(levelDirection(-3.4, 637900, 660700)).toBe("down");
    expect(levelDirection(6.9, 27350, 25583)).toBe("up");
  });

  it("is flat when the change shows as 0%", () => {
    const level = roundLevel(percentChangeToLevel(74620, 0.03) as number);
    expect(level).toBe(74600);
    expect(levelDirection(Number((0.03).toFixed(1)), level, 74620)).toBe(
      "flat"
    );
  });

  it("is flat when rounding puts the level on the other side of the base", () => {
    const level = roundLevel(percentChangeToLevel(50010, 0.05) as number);
    expect(level).toBe(50000);
    expect(levelDirection(Number((0.05).toFixed(1)), level, 50010)).toBe(
      "flat"
    );
  });
});

describe("percentChangeToLevel", () => {
  it("turns a % change from 2025 into a level", () => {
    expect(percentChangeToLevel(74620, -14)).toBeCloseTo(64173.2);
  });

  it("returns null when either side is missing", () => {
    expect(percentChangeToLevel(null, -14)).toBeNull();
    expect(percentChangeToLevel(74620, null)).toBeNull();
  });
});

describe("toChange", () => {
  const value = { median: 41997, lower: 29799, upper: 65621 };

  it("keeps % change questions as they are", () => {
    expect(
      toChange({ median: -2, lower: -4, upper: 0 }, "percentChange", null)
    ).toEqual({ median: -2, lower: -4, upper: 0 });
  });

  it("compares weeks with the region's own 2025 level", () => {
    const change = toChange(value, "weeks", 25582.67);
    expect(change?.median).toBeCloseTo(64.16, 1);
    expect(change?.lower).toBeCloseTo(16.48, 1);
  });

  it("has no change for share questions or without a level", () => {
    expect(
      toChange({ median: 34.6, lower: 31, upper: 39 }, "percent", 19)
    ).toBeNull();
    expect(toChange(value, "weeks", null)).toBeNull();
  });
});

describe("projectedPercentChange", () => {
  const projection = {
    baseYear: 2024,
    baseLevel: 79210,
    targetYear: 2034,
    targetLevel: 72820,
    source: {
      name: "Sample",
      url: "https://example.org",
      retrieved: "2026-12-16",
    },
  };

  it("compounds the projection's yearly rate from 2025", () => {
    expect(projectedPercentChange(projection, 2025)).toBe(0);
    expect(projectedPercentChange(projection, 2030)).toBeCloseTo(-4.12, 2);
  });

  it("returns null without a usable projection", () => {
    expect(projectedPercentChange(undefined, 2030)).toBeNull();
    expect(
      projectedPercentChange({ ...projection, baseLevel: 0 }, 2030)
    ).toBeNull();
  });
});

describe("roundLevel", () => {
  it("rounds to 10s, or 100s from 50,000", () => {
    expect(roundLevel(46780.26)).toBe(46780);
    expect(roundLevel(64173.2)).toBe(64200);
  });
});

describe("niceTicks", () => {
  it("covers the range in round steps", () => {
    expect(niceTicks(-18.4, 10)).toEqual([-20, -10, 0, 10]);
    expect(niceTicks(-4.7, 1.3)).toEqual([-6, -4, -2, 0, 2]);
  });
});

describe("tickDomain", () => {
  it("keeps the outer ticks when the data reaches near them", () => {
    expect(tickDomain([-20, -10, 0, 10], -18.4, 10)).toEqual([-20, 10]);
  });

  it("stops short of an outer tick over half a step past the data", () => {
    expect(tickDomain([-200, 0, 200, 400, 600], -31, 560)).toEqual([-81, 600]);
  });
});

describe("historyAsChange", () => {
  it("rebases levels on 2025 from the given year", () => {
    const history = {
      unit: "jobs",
      levels: { "2018": 90, "2019": 110, "2025": 100 },
      level2025: 100,
      source: {
        name: "Sample",
        url: "https://example.org",
        retrieved: "2026-12-16",
      },
    };
    const points = historyAsChange(history, 2019);
    expect(points.map((point) => point.year)).toEqual([2019, 2025]);
    expect(points[0]?.value).toBeCloseTo(10);
    expect(points[1]?.value).toBe(0);
  });
});
