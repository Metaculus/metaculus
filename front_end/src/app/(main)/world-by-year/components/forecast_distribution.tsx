"use client";

import { useTranslations } from "next-intl";
import { FC, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import cn from "@/utils/core/cn";

import { KIND_COLOR } from "./theme";
import { useWorldFormatters } from "./use_world_formatters";
import { WorldQuestion } from "../data/questions";
import {
  DISTRIBUTION_HEIGHT,
  DISTRIBUTION_TICK,
  distributionCurve,
  isOpenEnded,
} from "../helpers/area_section";
import { todayToTheDay, YEAR_MAX } from "../helpers/forecast";

// "Most likely" follows the median but stays this clear of the outer stops.
const STOP_GAP = 8;
const PLOT_HEIGHT = DISTRIBUTION_HEIGHT + DISTRIBUTION_TICK;

const stopClassName = "absolute top-0 whitespace-nowrap text-center";
const labelClassName =
  "mx-auto block w-max text-[11px] leading-[1.3] text-[var(--wby-t2)]";
const valueClassName =
  "block text-[15px] tabular-nums leading-[1.35] text-[rgba(var(--wby-ink),.94)] max-[720px]:text-[14px]";
const svgClassName = "absolute left-[calc(-1*var(--wby-bleed))] top-0 block";

type Measure = {
  width: number;
  bleed: number;
  early: number;
  likely: number;
  late: number;
};

type Props = {
  question: WorldQuestion;
};

// The forecast's whole distribution over three stops. The two outer stops sit
// at fixed spots and the curve is scaled to them, so the tails run on into
// the card's padding and fade there.
const ForecastDistribution: FC<Props> = ({ question }) => {
  const t = useTranslations();
  const { formatDate } = useWorldFormatters();
  const fadeId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const earlyRef = useRef<HTMLDivElement>(null);
  const likelyRef = useRef<HTMLDivElement>(null);
  const lateRef = useRef<HTMLDivElement>(null);
  const [measure, setMeasure] = useState<Measure | null>(null);

  // The curve hangs off the stops' own widths, which change with the
  // language and when the font arrives.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const early = earlyRef.current;
    const likely = likelyRef.current;
    const late = lateRef.current;
    if (!root || !early || !likely || !late) return;
    const update = () => {
      const next: Measure = {
        width: root.clientWidth,
        bleed:
          parseFloat(getComputedStyle(root).getPropertyValue("--wby-bleed")) ||
          0,
        early: early.offsetWidth,
        likely: likely.offsetWidth,
        late: late.offsetWidth,
      };
      setMeasure((previous) =>
        previous &&
        (Object.keys(next) as (keyof Measure)[]).every(
          (key) => previous[key] === next[key]
        )
          ? previous
          : next
      );
    };
    update();
    const observer = new ResizeObserver(update);
    [root, early, likely, late].forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const curve = useMemo(
    () =>
      measure && measure.width > 0
        ? distributionCurve(question, {
            width: measure.width,
            bleed: measure.bleed,
            earlyX: measure.early / 2,
            lateX: measure.width - measure.late / 2,
          })
        : null,
    [question, measure]
  );

  const open = isOpenEnded(question.p90);
  const color = KIND_COLOR[question.kind];
  // A forecast that began in the past is not said to start in a past year.
  const earlyYear = Math.max(
    Math.floor(question.p10),
    Math.floor(todayToTheDay())
  );
  const lateYear = Math.max(earlyYear, Math.floor(question.p90));

  let likelyLeft: number | null = null;
  if (measure && curve) {
    const min = measure.early + STOP_GAP + measure.likely / 2;
    const max = Math.max(
      min,
      measure.width - measure.late - STOP_GAP - measure.likely / 2
    );
    likelyLeft =
      Math.max(min, Math.min(max, curve.medianX - measure.bleed)) -
      measure.likely / 2;
  }

  return (
    <div
      ref={rootRef}
      className="relative [--wby-bleed:40px] max-[1100px]:[--wby-bleed:30px] max-[720px]:[--wby-bleed:20px]"
    >
      <div aria-hidden className="relative" style={{ height: PLOT_HEIGHT }}>
        {curve && (
          <>
            <svg
              width={curve.fullWidth}
              height={PLOT_HEIGHT}
              viewBox={`0 0 ${curve.fullWidth} ${PLOT_HEIGHT}`}
              className={cn(
                svgClassName,
                open
                  ? "[mask-image:linear-gradient(90deg,transparent,#000_var(--wby-bleed),#000_calc(100%_-_64px),transparent)]"
                  : "[mask-image:linear-gradient(90deg,transparent,#000_var(--wby-bleed),#000_calc(100%_-_var(--wby-bleed)),transparent)]"
              )}
            >
              <defs>
                <linearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={color} stopOpacity={0.42} />
                  <stop offset="1" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <path d={curve.area} fill={`url(#${fadeId})`} />
              <path
                d={curve.line}
                fill="none"
                stroke={color}
                strokeWidth={1.25}
              />
            </svg>
            <svg
              width={curve.fullWidth}
              height={PLOT_HEIGHT}
              viewBox={`0 0 ${curve.fullWidth} ${PLOT_HEIGHT}`}
              className={svgClassName}
            >
              {[curve.early, curve.late].map(
                (tick, i) =>
                  tick && (
                    <line
                      key={i}
                      x1={tick.x}
                      x2={tick.x}
                      y1={tick.y}
                      y2={PLOT_HEIGHT}
                      stroke="rgba(var(--wby-ink),.5)"
                      strokeWidth={1}
                    />
                  )
              )}
              <line
                x1={curve.medianX}
                x2={curve.medianX}
                y1={0}
                y2={PLOT_HEIGHT}
                stroke="var(--wby-fg)"
                strokeWidth={1.5}
                strokeDasharray="3 3"
              />
            </svg>
          </>
        )}
      </div>
      <div className="relative mt-[3px] h-[38px]">
        <div ref={earlyRef} className={cn(stopClassName, "left-0")}>
          <span className={labelClassName}>{t("worldByYearStopEarly")}</span>
          <span className={valueClassName}>{earlyYear}</span>
        </div>
        <div
          ref={likelyRef}
          className={cn(
            stopClassName,
            likelyLeft == null && "left-1/2 -translate-x-1/2"
          )}
          style={likelyLeft == null ? undefined : { left: likelyLeft }}
        >
          <span className={labelClassName}>{t("worldByYearStopLikely")}</span>
          <span className={valueClassName}>{formatDate(question.median)}</span>
        </div>
        <div ref={lateRef} className={cn(stopClassName, "right-0")}>
          <span className={labelClassName}>{t("worldByYearStopLate")}</span>
          <span className={valueClassName}>
            {open
              ? t("worldByYearStopAfter", { year: String(YEAR_MAX) })
              : lateYear}
          </span>
        </div>
      </div>
    </div>
  );
};

export default ForecastDistribution;
