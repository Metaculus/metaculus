"use client";
import { FC } from "react";

const BAR_COLOR = "#ffffff";
const BAR_WIDTH = 2.4;
const TICK_HEIGHT = 8;

type Props = {
  // set by Victory; x and y are the pixel position of datum.x (the lower end)
  x?: number;
  y?: number;
  datum?: { x: number; xUpper: number };
  scale?: { x: (value: number) => number };
};

/**
 * A confidence-interval style bar along the x axis from datum.x to
 * datum.xUpper (unscaled locations), with ticks at both ends
 */
const ResolutionRangeBar: FC<Props> = ({ x, y, datum, scale }) => {
  if (x == null || y == null || !datum || !scale) return null;
  const x2 = scale.x(datum.xUpper);
  const half = TICK_HEIGHT / 2;
  const segments = [
    [x, y, x2, y],
    [x, y - half, x, y + half],
    [x2, y - half, x2, y + half],
  ];
  return (
    <g pointerEvents="none">
      {segments.map(([x1, y1, x2, y2], i) => (
        <line
          key={i}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={BAR_COLOR}
          strokeWidth={BAR_WIDTH}
          strokeLinecap="square"
        />
      ))}
    </g>
  );
};

export default ResolutionRangeBar;
