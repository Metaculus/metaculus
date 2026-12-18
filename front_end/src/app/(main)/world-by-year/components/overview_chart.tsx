"use client";

import { useLocale, useTranslations } from "next-intl";
import { FC, useId, useMemo } from "react";

import cn from "@/utils/core/cn";

import { KIND_COLOR } from "./theme";
import { useWorldData } from "./world_data_provider";
import {
  BRACKET_SHARES,
  CHART_HEIGHT,
  CHART_WIDTH,
  OverviewBracket,
} from "../helpers/overview";

const BRACKET_TICK = 5;

const AXIS_LABELS = [
  { year: 2026, className: "left-0" },
  { year: 2040, className: "left-[56%] -translate-x-1/2" },
  { year: 2050, className: "right-0" },
];

const LEGEND = [
  ["cap", "worldByYearChartCapability"],
  ["use", "worldByYearChartAdoption"],
] as const;

const bracketPath = ({ x1, x2, y }: OverviewBracket) => {
  const from = x1 * CHART_WIDTH;
  const to = x2 * CHART_WIDTH;
  const tick = (x: number) =>
    `M${x} ${y - BRACKET_TICK} L${x} ${y + BRACKET_TICK}`;
  return `M${from} ${y} L${to} ${y} ${tick(from)} ${tick(to)}`;
};

const OverviewChart: FC = () => {
  const t = useTranslations();
  const locale = useLocale();
  const { overviewChart } = useWorldData();
  const bandId = useId();
  const formatPercent = useMemo(() => {
    const formatter = new Intl.NumberFormat(locale, {
      style: "percent",
      maximumFractionDigits: 0,
    });
    return (share: number) => formatter.format(share);
  }, [locale]);

  const axisValueClassName =
    "absolute right-0 bg-[var(--wby-card)] pl-1 text-[11px] text-[var(--wby-dim)]";

  return (
    <figure className="m-0 min-w-0 rounded-md border border-[var(--wby-line)] bg-[var(--wby-card)] px-[18px] pb-3.5 pt-4">
      <div className="flex flex-wrap gap-x-[22px] gap-y-1.5 text-[15px] text-[var(--wby-t2)]">
        {LEGEND.map(([kind, labelKey]) => (
          <div key={kind} className="flex items-center gap-2">
            <div
              className="h-[2.5px] w-[18px] rounded-sm"
              style={{ background: KIND_COLOR[kind] }}
            />
            {t(labelKey)}
          </div>
        ))}
      </div>
      <div className="relative mt-6">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          preserveAspectRatio="none"
          aria-hidden
          className="block h-[180px] w-full overflow-visible"
        >
          <defs>
            <linearGradient id={bandId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={KIND_COLOR.cap} stopOpacity={0.26} />
              <stop offset="1" stopColor={KIND_COLOR.use} stopOpacity={0.12} />
            </linearGradient>
          </defs>
          {BRACKET_SHARES.map((share) => (
            <line
              key={share}
              x1={0}
              x2={CHART_WIDTH}
              y1={CHART_HEIGHT * (1 - share)}
              y2={CHART_HEIGHT * (1 - share)}
              stroke="var(--wby-line)"
              strokeWidth={1}
              strokeDasharray="3 4"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <line
            x1={0}
            x2={CHART_WIDTH}
            y1={CHART_HEIGHT}
            y2={CHART_HEIGHT}
            stroke="var(--wby-line2)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <path d={overviewChart.bandPath} fill={`url(#${bandId})`} />
          <path
            d={overviewChart.capabilityPath}
            className="fill-none stroke-[2.5] [stroke-linejoin:round]"
            stroke={KIND_COLOR.cap}
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={overviewChart.adoptionPath}
            className="fill-none stroke-[2.5] [stroke-linejoin:round]"
            stroke={KIND_COLOR.use}
            vectorEffect="non-scaling-stroke"
          />
          {overviewChart.brackets.map((bracket) => (
            <path
              key={bracket.share}
              d={bracketPath(bracket)}
              className="fill-none stroke-[1.5]"
              stroke="var(--wby-fg)"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        <div className={cn(axisValueClassName, "-top-[7px]")}>
          {formatPercent(1)}
        </div>
        <div className={cn(axisValueClassName, "top-[83px]")}>
          {t("worldByYearChartHalf")}
        </div>
        {overviewChart.brackets.map((bracket) => (
          <span
            key={bracket.share}
            className="absolute -translate-x-1/2 whitespace-nowrap rounded-[3px] bg-[var(--wby-card)] px-1 text-[11.5px] font-medium leading-[15px] text-[var(--wby-fg)]"
            style={{
              left: `${((bracket.x1 + bracket.x2) / 2) * 100}%`,
              top: bracket.y - 22,
            }}
          >
            {t("worldByYearChartGapYears", { count: bracket.years })}
          </span>
        ))}
      </div>
      <div className="relative mt-1.5 h-[14px] text-[11px] text-[var(--wby-dim)]">
        {AXIS_LABELS.map((label) => (
          <span
            key={label.year}
            className={cn("absolute tabular-nums", label.className)}
          >
            {label.year}
          </span>
        ))}
      </div>
      <figcaption className="mt-3 text-[13px] leading-[1.5] text-[var(--wby-t3)] [text-wrap:pretty]">
        {t("worldByYearChartCaption")}
      </figcaption>
    </figure>
  );
};

export default OverviewChart;
