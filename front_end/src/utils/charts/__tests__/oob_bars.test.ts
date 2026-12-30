import { QuestionType } from "@/types/question";
import { cdfToPmf, computeQuartilesFromCDF } from "@/utils/math";

import {
  addOobGutters,
  findQuartileOobBar,
  formatOobMass,
  getOobBars,
  getOobSide,
} from "../oob_bars";

const linearCdf = (below: number, above: number, bins = 200) =>
  Array.from(
    { length: bins + 1 },
    (_, i) => below + ((1 - below - above) * i) / bins
  );

const question = (
  lower: boolean,
  upper: boolean,
  type = QuestionType.Numeric
) => ({
  type,
  open_lower_bound: lower,
  open_upper_bound: upper,
});

describe("getOobBars", () => {
  it.each([
    [0.3, 0.05, 200],
    [0.001, 0.96, 200],
    [0.2, 0.2, 50],
  ])(
    "makes areas proportional to mass (below %p, above %p, %p bins)",
    (below, above, bins) => {
      const pmf = cdfToPmf(linearCdf(below, above, bins));
      const inboundArea =
        pmf.slice(1, -1).reduce((sum, value) => sum + value, 0) / bins;
      const inboundMass = 1 - below - above;
      const bars = getOobBars(pmf, question(true, true));

      expect(bars.map((bar) => bar.side)).toEqual(["lower", "upper"]);
      bars.forEach((bar, index) => {
        const area = (bar.x1 - bar.x0) * bar.height;
        expect(bar.mass).toBeCloseTo([below, above][index] as number, 10);
        expect(area / inboundArea).toBeCloseTo(bar.mass / inboundMass, 8);
      });
    }
  );

  it("draws bars outside the range and only at open bounds", () => {
    const pmf = cdfToPmf(linearCdf(0.1, 0.2));
    const [upper, ...rest] = getOobBars(pmf, question(false, true));
    expect(rest).toEqual([]);
    expect(upper?.side).toBe("upper");
    expect(upper?.x0).toBeGreaterThan(1);
    expect((upper?.x1 ?? 0) - (upper?.x0 ?? 0)).toBeCloseTo(0.05, 10);
    expect(getOobBars(pmf, question(false, false))).toEqual([]);
  });

  it("leaves discrete questions and empty distributions alone", () => {
    const pmf = cdfToPmf(linearCdf(0.1, 0.2, 10));
    expect(
      getOobBars(pmf, question(true, true, QuestionType.Discrete))
    ).toEqual([]);
    expect(getOobBars([], question(true, true))).toEqual([]);
  });
});

describe("addOobGutters", () => {
  it("makes room only at open bounds", () => {
    expect(addOobGutters([0, 1], question(false, false))).toEqual([0, 1]);
    const [min, max] = addOobGutters([0, 1], question(false, true));
    expect(min).toBe(0);
    const bars = getOobBars(cdfToPmf(linearCdf(0, 0.2)), question(false, true));
    expect(max).toBeCloseTo(bars[0]?.x1 as number, 10);
  });

  it("widens both sides of a shared domain whatever the bounds", () => {
    const shared = { isSharedDomain: true };
    expect(addOobGutters([0, 2], question(false, true), shared)).toEqual(
      addOobGutters([0, 2], question(true, false), shared)
    );
  });
});

describe("findQuartileOobBar", () => {
  it("returns the bar holding a quartile that is out of bounds", () => {
    const cdf = linearCdf(0.3, 0.4);
    const bars = getOobBars(cdfToPmf(cdf), question(true, true));
    const { lower25, median, upper75 } = computeQuartilesFromCDF(cdf);
    expect(findQuartileOobBar(lower25, bars)?.side).toBe("lower");
    expect(findQuartileOobBar(median, bars)).toBeUndefined();
    expect(findQuartileOobBar(upper75, bars)?.side).toBe("upper");
  });
});

it("maps locations to sides", () => {
  expect([-0.01, 0, 0.5, 1, 1.01].map(getOobSide)).toEqual([
    "lower",
    null,
    null,
    null,
    "upper",
  ]);
});

it("formats masses without rounding to 0% or 100%", () => {
  expect([0.0064, 0.0996, 0.099, 0.717, 0.9951].map(formatOobMass)).toEqual([
    "0.6%",
    "10%",
    "9.9%",
    "72%",
    "99.5%",
  ]);
});
