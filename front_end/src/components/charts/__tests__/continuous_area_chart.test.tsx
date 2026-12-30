import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ComponentProps } from "react";

import { GraphingQuestionProps, QuestionType } from "@/types/question";
import { cdfToPmf } from "@/utils/math";

import messages from "../../../../messages/en.json";
import ContinuousAreaChart from "../continuous_area_chart";
import MinifiedContinuousAreaChart from "../minified_continuous_area_chart";

const numericQuestion: GraphingQuestionProps = {
  type: QuestionType.Numeric,
  scaling: { range_min: 0, range_max: 100, zero_point: null },
  open_lower_bound: true,
  open_upper_bound: true,
  inbound_outcome_count: 200,
};
const discreteQuestion: GraphingQuestionProps = {
  ...numericQuestion,
  type: QuestionType.Discrete,
  inbound_outcome_count: 10,
};

const community = (below: number, above: number, bins = 200) => {
  const cdf = Array.from(
    { length: bins + 1 },
    (_, i) => below + ((1 - below - above) * i) / bins
  );
  return { cdf, pmf: cdfToPmf(cdf), type: "community" as const };
};

const renderChart = (props: ComponentProps<typeof ContinuousAreaChart>) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ContinuousAreaChart width={600} height={150} {...props} />
    </NextIntlClientProvider>
  ).container;

const getBars = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("[data-oob-bar]")).map((bar) => ({
    side: bar.getAttribute("data-oob-bar"),
    height: Number(bar.querySelector("rect")?.getAttribute("height")),
  }));

const getText = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("text")).map((el) => el.textContent);

beforeAll(() => {
  Object.defineProperty(globalThis, "ResizeObserver", {
    configurable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
});

describe("out of bounds mass", () => {
  it("is drawn as labelled bars with heights proportional to the mass", () => {
    const container = renderChart({
      question: numericQuestion,
      data: [community(0.1, 0.4)],
    });
    const [lower, upper] = getBars(container);
    expect(lower?.side).toBe("lower");
    expect(upper?.side).toBe("upper");
    expect((upper?.height ?? 0) / (lower?.height ?? 1)).toBeCloseTo(4, 5);
    expect(getText(container)).toEqual(expect.arrayContaining(["10%", "40%"]));
  });

  it("is only drawn at open bounds and on the pdf", () => {
    const data = [community(0, 0.4)];
    const question = { ...numericQuestion, open_lower_bound: false };
    expect(getBars(renderChart({ question, data })).map((b) => b.side)).toEqual(
      ["upper"]
    );
    expect(
      getBars(renderChart({ question, data, graphType: "cdf" }))
    ).toHaveLength(0);
  });

  it("does not leak a hidden community prediction", () => {
    const container = renderChart({
      question: numericQuestion,
      data: [
        community(0.1, 0.8),
        { ...community(0.2, 0.2), type: "user" as const },
      ],
      hideCP: true,
    });
    expect(getBars(container)).toHaveLength(2);
    expect(getText(container)).not.toContain("80%");
  });

  it("is drawn on the minified chart too", () => {
    const { container } = render(
      <MinifiedContinuousAreaChart
        question={numericQuestion}
        data={[community(0.1, 0.4)]}
        width={200}
        height={50}
      />
    );
    expect(getBars(container)).toHaveLength(2);
  });

  it("scales the axis of discrete questions to the tallest bar", () => {
    const container = renderChart({
      question: discreteQuestion,
      data: [community(0, 0.8, 10)],
    });
    expect(getBars(container)).toHaveLength(0);
    const ticks = getText(container)
      .filter((text) => text?.endsWith("%"))
      .map((text) => parseFloat(text ?? ""));
    expect(Math.max(...ticks)).toBeGreaterThan(60);
  });
});
