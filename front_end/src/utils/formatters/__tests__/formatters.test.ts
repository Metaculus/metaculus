import { abbreviatedNumber, formatSignedNumber } from "../number";
import { getWholePctDisplayValue, getWholePctText } from "../prediction";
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

describe("getWholePctText", () => {
  it("rounds to a whole percent", () => {
    expect(getWholePctText(0.376)).toBe("38");
    expect(getWholePctText(0.5)).toBe("50");
  });

  it("never reads 0 or 100 for an open forecast", () => {
    expect(getWholePctText(0.001)).toBe("<1");
    expect(getWholePctText(0.004)).toBe("<1");
    expect(getWholePctText(0.996)).toBe(">99");
    expect(getWholePctText(0.999)).toBe(">99");
  });

  it("reads 0 and 100 for exact certainties", () => {
    expect(getWholePctText(0)).toBe("0");
    expect(getWholePctText(1)).toBe("100");
  });

  it("adds the percent sign in the display value", () => {
    expect(getWholePctDisplayValue(0.004)).toBe("<1%");
    expect(getWholePctDisplayValue(0.62)).toBe("62%");
    expect(getWholePctDisplayValue(null)).toBe("?");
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
