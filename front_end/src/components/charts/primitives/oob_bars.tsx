"use client";
import { FC } from "react";

import { CHART_FONT_STYLE } from "@/constants/chart_typography";
import { formatOobMass, OobBar, OobSide } from "@/utils/charts/oob_bars";

export const OOB_LABEL_LINE_HEIGHT = 11;
const LABEL_OFFSET = 3;
const LABEL_CHAR_WIDTH = 6;
const MIN_LABELED_MASS = 0.005;

export type OobBarsSeries = {
  bars: OobBar[];
  fill?: string;
  fillOpacity: number;
  stroke?: string;
  strokeDasharray?: string;
  strokeWidth?: number;
  // outline the whole bar rather than only its top edge
  outlined?: boolean;
  labelColor?: string;
};

type Props = {
  series: OobBarsSeries[];
  chartWidth: number;
  // set by Victory
  scale?: { x: (value: number) => number; y: (value: number) => number };
};

type Label = {
  x: number;
  y: number;
  text: string;
  color: string;
  // drawn over the taller bar of another series
  isOverBar?: boolean;
};

const OobBars: FC<Props> = ({ series, chartWidth, scale }) => {
  if (!scale) return null;
  const baseline = scale.y(0);

  const getLabels = (side: OobSide): Label[] => {
    const labels: Label[] = series
      .flatMap(({ bars, labelColor }) => {
        const bar = bars.find((bar) => bar.side === side);
        if (!bar || !labelColor || bar.mass < MIN_LABELED_MASS) return [];
        const text = formatOobMass(bar.mass);
        const halfWidth = (text.length * LABEL_CHAR_WIDTH) / 2;
        const center = scale.x((bar.x0 + bar.x1) / 2);
        return {
          x: Math.min(Math.max(center, halfWidth), chartWidth - halfWidth),
          y: scale.y(bar.height) - LABEL_OFFSET,
          text,
          color: labelColor,
        };
      })
      .sort((a, b) => b.y - a.y);
    labels.forEach((label, index) => {
      const below = labels[index - 1];
      if (!below) return;
      below.isOverBar = true;
      label.y = Math.min(label.y, below.y - OOB_LABEL_LINE_HEIGHT);
    });
    return labels;
  };

  return (
    <g pointerEvents="none">
      {series.map(({ bars, ...style }, index) =>
        bars.map((bar) => {
          const left = scale.x(bar.x0);
          const right = scale.x(bar.x1);
          const top = scale.y(bar.height);
          return (
            <g key={`${index}-${bar.side}`} data-oob-bar={bar.side}>
              <rect
                x={left}
                y={top}
                width={right - left}
                height={baseline - top}
                fill={style.fill}
                fillOpacity={style.fillOpacity}
              />
              <path
                d={
                  style.outlined
                    ? `M${left},${baseline}V${top}H${right}V${baseline}`
                    : `M${left},${top}H${right}`
                }
                fill="none"
                stroke={style.stroke}
                strokeWidth={style.strokeWidth}
                strokeDasharray={style.strokeDasharray}
              />
            </g>
          );
        })
      )}
      {[...getLabels("lower"), ...getLabels("upper")].map((label, index) => (
        <text
          key={index}
          x={label.x}
          y={label.y}
          textAnchor="middle"
          className="stroke-gray-0 dark:stroke-gray-0-dark"
          strokeWidth={label.isOverBar ? 2 : 0}
          paintOrder="stroke"
          style={{ ...CHART_FONT_STYLE.tick, fill: label.color }}
        >
          {label.text}
        </text>
      ))}
    </g>
  );
};

export default OobBars;
