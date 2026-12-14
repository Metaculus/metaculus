import { FC, useId } from "react";

import cn from "@/utils/core/cn";

import { KIND_COLOR } from "./theme";
import { WorldQuestion } from "../data/questions";
import {
  DENSITY_HEIGHT,
  DENSITY_WIDTH,
  densityPaths,
} from "../helpers/area_section";
import { linearPosition } from "../helpers/forecast";

const AXIS_YEARS = [2026, 2040, 2050];

type Props = {
  question: WorldQuestion;
  className?: string;
  svgClassName: string;
  hideAxis?: boolean;
};

// The forecast's density with the median dashed.
const DensityChart: FC<Props> = ({
  question,
  className,
  svgClassName,
  hideAxis,
}) => {
  const fadeId = useId();
  const color = KIND_COLOR[question.kind];
  const medianX = linearPosition(question.median) * DENSITY_WIDTH;
  const paths = densityPaths(question);

  return (
    <div className={className}>
      <svg
        viewBox={`0 0 ${DENSITY_WIDTH} ${DENSITY_HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden
        className={cn("block w-full", svgClassName)}
      >
        <defs>
          <linearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity={0.42} />
            <stop offset="1" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <path d={paths.area} fill={`url(#${fadeId})`} />
        <path
          d={paths.line}
          fill="none"
          stroke={color}
          strokeWidth={1.25}
          vectorEffect="non-scaling-stroke"
        />
        <line
          x1={medianX}
          x2={medianX}
          y1={0}
          y2={DENSITY_HEIGHT}
          stroke="var(--wby-fg)"
          strokeWidth={1.5}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {!hideAxis && (
        <div className="mt-[5px] flex justify-between text-[11px] tabular-nums text-[var(--wby-dim)]">
          {AXIS_YEARS.map((axisYear) => (
            <span key={axisYear}>{axisYear}</span>
          ))}
        </div>
      )}
    </div>
  );
};

export default DensityChart;
