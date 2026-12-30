import { isNil } from "lodash";
import React, { ComponentProps } from "react";
import { Point, Tuple, VictoryLabel } from "victory";

import { CHART_STROKE_WIDTH } from "@/constants/chart_stroke";
import { Line } from "@/types/charts";
import {
  getClosestXValue,
  getClosestYValue,
  interpolateYValue,
} from "@/utils/charts/helpers";
import { getOobSide, OobBar } from "@/utils/charts/oob_bars";

const SIZE = 4;

type Props<T> = {
  chartData: Array<{
    type: T;
    line: Line;
    color: string;
    graphType: "pmf" | "cdf";
    oobBars?: OobBar[];
  }>;
  chartWidth: number;
  chartHeight: number;
  paddingBottom?: number;
  paddingTop?: number;
  paddingLeft?: number;
  paddingRight?: number;
  yDomain: Tuple<number>;
  xDomain: Tuple<number>;
  barWidth: number;
  discrete?: boolean;
  suppress?: boolean;
};

const LineCursorPoints = <T extends string>({
  chartData,
  yDomain,
  xDomain,
  chartWidth,
  chartHeight,
  barWidth,
  paddingBottom = 0,
  paddingTop = 0,
  paddingLeft = 0,
  paddingRight = 0,
  x,
  datum,
  discrete,
  suppress,
}: ComponentProps<typeof VictoryLabel> & Props<T>) => {
  if (suppress || isNil(datum?.x) || isNil(datum?.y) || isNil(x)) {
    return null;
  }
  const availableWidth = chartWidth - paddingLeft - paddingRight;
  const availableHeight = chartHeight - paddingBottom - paddingTop;
  const scaleX = (value: number) =>
    ((value - xDomain[0]) / (xDomain[1] - xDomain[0])) * availableWidth +
    paddingLeft;
  const oobSide = discrete ? null : getOobSide(datum.x);

  return (
    <>
      {chartData.map(({ line, color, graphType, oobBars }, index) => {
        if (oobSide && graphType === "pmf") {
          const bar = oobBars?.find((bar) => bar.side === oobSide);
          if (!bar) return null;
          const barHeight = (bar.height / yDomain[1]) * availableHeight;
          return (
            <rect
              key={index}
              x={scaleX(bar.x0)}
              y={chartHeight - paddingBottom - barHeight}
              width={scaleX(bar.x1) - scaleX(bar.x0)}
              height={barHeight}
              style={{
                fill: color,
                opacity: 0.3,
              }}
            />
          );
        }

        const yValue = discrete
          ? getClosestYValue(datum.x, line)
          : interpolateYValue(datum.x, line);

        // adjust the scaledY using the visible graph area
        // the graph is visually stretched from top due to padding, so we need to add the top padding after scaling
        const scaledY = ((yValue ?? 0) / yDomain[1]) * availableHeight;
        // adjust the final position by adding paddingBottom to place it in the correct position
        const finalScaledY = chartHeight - scaledY - paddingBottom;

        const scaledX = scaleX(getClosestXValue(datum.x, line)) - barWidth / 2;

        return discrete ? (
          <rect
            key={index}
            x={scaledX}
            y={finalScaledY}
            width={barWidth}
            height={scaledY}
            style={{
              fill: color,
              opacity: 0.3,
            }}
          />
        ) : (
          <Point
            key={index}
            x={oobSide ? scaleX(oobSide === "lower" ? 0 : 1) : x}
            y={finalScaledY}
            size={SIZE}
            style={{
              fill: color,
              stroke: "white",
              strokeWidth: CHART_STROKE_WIDTH.cursor,
            }}
          />
        );
      })}
    </>
  );
};
export default LineCursorPoints;
