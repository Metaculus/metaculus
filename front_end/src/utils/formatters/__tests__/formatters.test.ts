import { abbreviatedNumber, formatSignedNumber } from "../number";
import { getCompactPctDisplayValue, getCompactPctText } from "../prediction";
import cases from "./abbreviated_number_cases.json";

type AbbreviatedNumberCase = {
  value: number;
  expected: string;
  sigfigs?: number;
  minThousandsPow?: number;
};

// The same cases pin utils/formatters.py, so the two stay in step.
describe("abbreviatedNumber", () => {
  for (const c of cases as AbbreviatedNumberCase[]) {
    it(`formats ${c.value} as ${c.expected}`, () => {
      expect(
        abbreviatedNumber(
          c.value,
          c.sigfigs,
          false,
          undefined,
          c.minThousandsPow
        )
      ).toBe(c.expected);
    });
  }
});

describe("getCompactPctText", () => {
  it("rounds to a whole percent between 5% and 95%", () => {
    expect(getCompactPctText(0.376)).toBe("38");
    expect(getCompactPctText(0.05)).toBe("5");
    expect(getCompactPctText(0.95)).toBe("95");
  });

  it("shows 1 decimal below 5% and above 95%", () => {
    expect(getCompactPctText(0.032)).toBe("3.2");
    expect(getCompactPctText(0.004)).toBe("0.4");
    expect(getCompactPctText(0.001)).toBe("0.1");
    expect(getCompactPctText(0.996)).toBe("99.6");
    expect(getCompactPctText(0.999)).toBe("99.9");
  });

  it("strips a trailing .0", () => {
    expect(getCompactPctText(0.03)).toBe("3");
  });

  it("adds decimals until an open forecast no longer reads 0 or 100", () => {
    expect(getCompactPctText(0.0004)).toBe("0.04");
    expect(getCompactPctText(0.9996)).toBe("99.96");
  });

  it("reads 0 and 100 for exact certainties", () => {
    expect(getCompactPctText(0)).toBe("0");
    expect(getCompactPctText(1)).toBe("100");
  });

  it("adds the percent sign in the display value", () => {
    expect(getCompactPctDisplayValue(0.004)).toBe("0.4%");
    expect(getCompactPctDisplayValue(0.62)).toBe("62%");
    expect(getCompactPctDisplayValue(null)).toBe("?");
  });
});

describe("formatSignedNumber", () => {
  it("signs values by their rounded value", () => {
    expect(formatSignedNumber(1.23)).toBe("+1.2");
    expect(formatSignedNumber(-1.23)).toBe("-1.2");
  });

  it("gives no sign to a value that rounds to zero", () => {
    expect(formatSignedNumber(0)).toBe("0.0");
    expect(formatSignedNumber(0.04)).toBe("0.0");
    expect(formatSignedNumber(-0.04)).toBe("0.0");
  });
});
