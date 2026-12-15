"use client";

import { useTranslations } from "next-intl";
import { FC, useId, useLayoutEffect, useRef, useState } from "react";

import cn from "@/utils/core/cn";

import LaneAxisRow from "./lane_axis";
import { KIND_COLOR, TODAY_PILL_CLASSNAME } from "./theme";
import {
  isOpenEnded,
  Lane,
  laneAxis,
  pairLinkPath,
} from "../helpers/area_section";
import { todayToTheDay } from "../helpers/forecast";

const ROW_HEIGHT = 13;
const ROWS_TOP = 27;
const ROWS_BOTTOM = 2;
const GRID_TOP = ROWS_TOP - 6;
// Just under the Today flag.
const TODAY_LINE_TOP = 16;
const BAR_HEIGHT = 4;
const BAR_MIN_WIDTH = 4;
const DOT_RADIUS = 3.6;
const LINK_GAP = 4;

type Sizes = { width: number; pill: number; axisLabel: number };

type Props = {
  lanes: Lane[];
  activeIndex: number;
};

// The phone's stand-in for the lanes: every forecast of the area as a thin
// bar on the lanes' even timeline, with no names. It only shows where the
// statement on the card sits; nothing in it can be pressed.
const AreaStrip: FC<Props> = ({ lanes, activeIndex }) => {
  const t = useTranslations();
  const fadeId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLElement>(null);
  const axisLabelRef = useRef<HTMLSpanElement>(null);
  const [today] = useState(todayToTheDay);
  const [sizes, setSizes] = useState<Sizes | null>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const pill = pillRef.current;
    if (!root || !pill) return;
    const measure = () => {
      if (!root.clientWidth) return;
      const next: Sizes = {
        width: root.clientWidth,
        pill: pill.getBoundingClientRect().width,
        axisLabel: axisLabelRef.current?.offsetWidth ?? 0,
      };
      setSizes((previous) =>
        previous &&
        previous.width === next.width &&
        previous.pill === next.pill &&
        previous.axisLabel === next.axisLabel
          ? previous
          : next
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(pill);
    return () => observer.disconnect();
  }, []);

  const height = ROWS_TOP + lanes.length * ROW_HEIGHT + ROWS_BOTTOM;
  const axis = sizes && laneAxis(sizes, today);

  const rows = axis
    ? lanes.map(({ question }, i) => {
        const { width, position } = axis;
        const from = position(question.p10) * width;
        const open = isOpenEnded(question.p90);
        return {
          y: ROWS_TOP + i * ROW_HEIGHT + ROW_HEIGHT / 2,
          from,
          to: Math.max(
            from + BAR_MIN_WIDTH,
            open ? width : position(question.p90) * width
          ),
          median: position(question.median) * width,
          open,
        };
      })
    : [];
  const partnerIndex = lanes[activeIndex]?.partnerIndex ?? null;

  return (
    <div ref={rootRef} aria-hidden className="relative select-none">
      <svg width="100%" height={height} className="block overflow-visible">
        <defs>
          {(["cap", "use"] as const).map((kind) => (
            <linearGradient key={kind} id={`${fadeId}${kind}`}>
              <stop offset=".7" stopColor={KIND_COLOR[kind]} />
              <stop offset="1" stopColor={KIND_COLOR[kind]} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        {axis?.years.map((year) => {
          const x = Math.round(axis.position(year) * axis.width) + 0.5;
          return (
            <line
              key={year}
              x1={x}
              x2={x}
              y1={GRID_TOP}
              y2={height}
              stroke="rgba(var(--wby-ink),.07)"
            />
          );
        })}
        {axis && (
          <line
            x1={axis.todayX + 0.5}
            x2={axis.todayX + 0.5}
            y1={TODAY_LINE_TOP}
            y2={height}
            stroke="rgba(var(--wby-ink),.3)"
            strokeWidth={1.25}
            strokeDasharray="3 3"
          />
        )}
        {lanes.map(({ question, partnerIndex: partner, linkedAdoption }, i) => {
          const capability = rows[i];
          const adoption = partner == null ? null : rows[partner];
          if (linkedAdoption || !capability || !adoption) return null;
          return (
            <path
              key={question.id}
              d={pairLinkPath(
                capability.median,
                capability.y + LINK_GAP,
                adoption.y,
                adoption.from,
                adoption.to
              )}
              fill="none"
              strokeWidth={1.25}
              className={cn(
                "transition-[stroke] duration-200 motion-reduce:transition-none",
                activeIndex === i || activeIndex === partner
                  ? "[stroke:rgba(var(--wby-ink),.8)]"
                  : "[stroke:rgba(var(--wby-ink),.4)]"
              )}
            />
          );
        })}
        {lanes.map(({ question }, i) => {
          const row = rows[i];
          if (!row) return null;
          const color = KIND_COLOR[question.kind];
          return (
            // The faintest lane still has to stand 3:1 against the band.
            <g
              key={question.id}
              className={cn(
                "transition-opacity duration-200 motion-reduce:transition-none",
                i === activeIndex
                  ? "opacity-100"
                  : i === partnerIndex
                    ? "opacity-[.85] dark:opacity-80"
                    : "opacity-70 dark:opacity-60"
              )}
            >
              <rect
                x={row.from}
                y={row.y - BAR_HEIGHT / 2}
                width={row.to - row.from}
                height={BAR_HEIGHT}
                rx={BAR_HEIGHT / 2}
                fill={row.open ? `url(#${fadeId}${question.kind})` : color}
              />
              <circle cx={row.median} cy={row.y} r={DOT_RADIUS} fill={color} />
            </g>
          );
        })}
      </svg>
      <b
        ref={pillRef}
        className={cn("absolute top-0 z-[2]", TODAY_PILL_CLASSNAME)}
        style={{ left: axis?.pillLeft ?? 0 }}
      >
        {t("worldByYearToday")}
      </b>
      {lanes.length > 1 && (
        <span className="absolute right-0 top-px text-[11px] tabular-nums leading-[1.3] text-[var(--wby-t2)]">
          {t("worldByYearStatementPosition", {
            index: String(activeIndex + 1),
            total: String(lanes.length),
          })}
        </span>
      )}
      <LaneAxisRow axis={axis} labelRef={axisLabelRef} compact />
    </div>
  );
};

export default AreaStrip;
