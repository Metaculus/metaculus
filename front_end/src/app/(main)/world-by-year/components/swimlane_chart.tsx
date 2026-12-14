"use client";

import { useTranslations } from "next-intl";
import {
  CSSProperties,
  FC,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import cn from "@/utils/core/cn";

import { KIND_COLOR, TODAY_PILL_CLASSNAME } from "./theme";
import {
  axisTicks,
  isOpenEnded,
  Lane,
  LANE_YEARS,
  laneScale,
  pairLinkPath,
  todayAsYear,
} from "../helpers/area_section";
import { percent } from "../helpers/timeline_layout";

// A linked adoption's name starts at least this far right of its capability's
// dot, which leaves room for the link to come down.
const LINK_GAP = 12;
const BAR_MIN_WIDTH = 8;
const DOT_RADIUS = 6;
// From a lane's bottom edge up to the middle of its bar.
const BAR_FROM_BOTTOM = 14;

const DOT_GAP_MASK =
  "[mask-image:radial-gradient(circle_at_var(--wby-mx,50%)_50%,transparent_7.6px,#000_8.2px)]";
const OPEN_BAR_MASK =
  "rounded-r-none [mask-image:radial-gradient(circle_at_var(--wby-mx,50%)_50%,transparent_7.6px,#000_8.2px),linear-gradient(90deg,#000_calc(100%_-_30px),transparent)] [mask-composite:intersect] [-webkit-mask-composite:source-in]";
const ELBOW_MARK =
  "before:absolute before:-left-4 before:top-[.05em] before:h-[.6em] before:w-[9px] before:rounded-bl-[5px] before:border-b-[1.5px] before:border-l-[1.5px] before:border-[rgba(var(--wby-ink),.45)] before:content-['']";

type Sizes = {
  width: number;
  height: number;
  pill: number;
  axisLabel: number;
  // Each lane name's width on one line.
  labels: number[];
};

const sameSizes = (a: Sizes, b: Sizes) =>
  a.width === b.width &&
  a.height === b.height &&
  a.pill === b.pill &&
  a.axisLabel === b.axisLabel &&
  a.labels.length === b.labels.length &&
  a.labels.every((label, i) => label === b.labels[i]);

type Props = {
  lanes: Lane[];
  activeIndex: number;
  onSelect: (index: number) => void;
  onOpen: (questionId: string) => void;
};

// Every forecast in the area as a lane on an even timeline that fits the
// card. A lane shows its forecast in the statement deck and opens it.
const SwimlaneChart: FC<Props> = ({ lanes, activeIndex, onSelect, onOpen }) => {
  const t = useTranslations();
  const plotRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLElement>(null);
  const axisLabelRef = useRef<HTMLSpanElement>(null);
  const laneRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const labelRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const textRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const touchRef = useRef(false);
  const [today] = useState(todayAsYear);
  const [sizes, setSizes] = useState<Sizes | null>(null);
  const [barYs, setBarYs] = useState<number[]>([]);
  const laneCount = lanes.length;

  const measure = useCallback(() => {
    const plot = plotRef.current;
    const pill = pillRef.current;
    if (!plot || !pill || !plot.clientWidth) return;
    const labels = labelRefs.current.slice(0, laneCount);
    const texts = textRefs.current.slice(0, laneCount);
    // Names are measured on one line at their resting weight, whatever they
    // look like right now.
    labels.forEach((label, i) => {
      const text = texts[i];
      if (!label || !text) return;
      label.style.whiteSpace = "nowrap";
      label.style.maxWidth = "none";
      text.style.fontWeight = "400";
    });
    const next: Sizes = {
      width: plot.clientWidth,
      height: plot.clientHeight,
      pill: pill.getBoundingClientRect().width,
      axisLabel: axisLabelRef.current?.offsetWidth ?? 0,
      labels: texts.map((text) => text?.offsetWidth ?? 0),
    };
    labels.forEach((label, i) => {
      const text = texts[i];
      if (!label || !text) return;
      label.style.whiteSpace = "";
      label.style.maxWidth = "";
      text.style.fontWeight = "";
    });
    setSizes((previous) =>
      previous && sameSizes(previous, next) ? previous : next
    );
  }, [laneCount]);

  // The scale hangs off the chart's width and the Today pill's, and each
  // name's place off its own width, so all of them are watched: they change
  // with the window, the language and the font arriving.
  useLayoutEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    [plotRef.current, pillRef.current, ...labelRefs.current].forEach(
      (el) => el && observer.observe(el)
    );
    return () => observer.disconnect();
  }, [measure]);

  const todayX = sizes ? Math.round(sizes.pill / 2) : 0;
  const width = sizes?.width ?? 0;
  const position = sizes ? laneScale(width, todayX, today) : null;

  const geometry = lanes.map(
    ({ question, partnerIndex, linkedAdoption }, i) => {
      if (!sizes || !position) return null;
      const from = position(question.p10);
      const open = isOpenEnded(question.p90);
      const to = open ? 1 : position(question.p90);
      const median = position(question.median);
      const capability =
        linkedAdoption && partnerIndex != null ? lanes[partnerIndex] : null;
      const minLeft = capability
        ? position(capability.question.median) * width + LINK_GAP
        : 0;
      const labelWidth = sizes.labels[i] ?? 0;
      const fits = labelWidth <= width - minLeft;
      return {
        from,
        to,
        median,
        open,
        fits,
        labelLeft: fits
          ? Math.max(
              minLeft,
              Math.min(width - labelWidth, median * width - labelWidth / 2)
            )
          : 0,
        // The elbow mark stands in where no link can be drawn to the lane.
        elbow: linkedAdoption && !fits,
      };
    }
  );

  const fitsKey = geometry.map((lane) => (lane?.fits ? 1 : 0)).join("");
  useLayoutEffect(() => {
    if (!sizes) return;
    const next = laneRefs.current
      .slice(0, laneCount)
      .map((lane) =>
        lane ? lane.offsetTop + lane.offsetHeight - BAR_FROM_BOTTOM : 0
      );
    setBarYs((previous) =>
      previous.length === next.length && previous.every((y, i) => y === next[i])
        ? previous
        : next
    );
  }, [sizes, fitsKey, laneCount]);

  const years = LANE_YEARS.filter((year) => year > today);
  const ticks =
    sizes && position
      ? axisTicks(
          years.map((year) => position(year) * width),
          width,
          sizes.axisLabel
        )
      : [];

  const links = lanes.flatMap(
    ({ question, partnerIndex, linkedAdoption }, i) => {
      if (linkedAdoption || partnerIndex == null) return [];
      const capability = geometry[i];
      const adoption = geometry[partnerIndex];
      const fromY = barYs[i];
      const toY = barYs[partnerIndex];
      if (!capability || !adoption?.fits || fromY == null || toY == null) {
        return [];
      }
      const barStart = adoption.from * width;
      return [
        {
          id: question.id,
          active: activeIndex === i || activeIndex === partnerIndex,
          d: pairLinkPath(
            capability.median * width,
            fromY + DOT_RADIUS + 3,
            toY,
            barStart,
            Math.max(barStart + BAR_MIN_WIDTH, adoption.to * width)
          ),
        },
      ];
    }
  );

  const pillLeft = sizes
    ? Math.max(
        0,
        Math.min(width - sizes.pill, Math.round(todayX + 0.6 - sizes.pill / 2))
      )
    : 0;

  return (
    <div className="relative z-[2] flex min-w-0 flex-col border-l border-[var(--wby-divider)] px-[26px] pb-2.5 pt-4">
      <div
        ref={plotRef}
        className="relative flex flex-1 flex-col justify-between pt-[35px]"
      >
        <div aria-hidden className="pointer-events-none absolute inset-0">
          {position &&
            years.map((year) => (
              <i
                key={year}
                className="absolute inset-y-0 border-l border-[rgba(var(--wby-ink),.07)]"
                style={{ left: percent(position(year)) }}
              />
            ))}
          {sizes && (
            <i
              className="absolute bottom-0 top-5 border-l-[1.25px] border-dashed border-[rgba(var(--wby-ink),.3)]"
              style={{ left: todayX }}
            />
          )}
          <b
            ref={pillRef}
            className={cn("absolute top-[11px] z-[2]", TODAY_PILL_CLASSNAME)}
            style={{ left: pillLeft }}
          >
            {t("worldByYearToday")}
          </b>
        </div>
        {lanes.map(({ question, partnerIndex, linkedAdoption }, i) => {
          const lane = geometry[i];
          const active = i === activeIndex;
          const color = KIND_COLOR[question.kind];
          const label = t(question.headlineKey);
          return (
            <button
              key={question.id}
              ref={(el) => {
                laneRefs.current[i] = el;
              }}
              type="button"
              aria-label={t("worldByYearOpenForecastNamed", { title: label })}
              onPointerDown={(event) => {
                touchRef.current = event.pointerType !== "mouse";
              }}
              // Not pointerenter, which also fires when the page scrolls a
              // lane under a pointer that is at rest.
              onPointerMove={(event) => {
                if (event.pointerType === "mouse" && !active) onSelect(i);
              }}
              onFocus={() => {
                if (!touchRef.current) onSelect(i);
              }}
              onKeyDown={() => {
                touchRef.current = false;
              }}
              onClick={(event) => {
                onSelect(i);
                // A finger shows the lane on the first tap and opens it on
                // the second.
                if (touchRef.current && event.detail > 0 && !active) return;
                onOpen(question.id);
              }}
              className={cn(
                "relative block w-full cursor-pointer appearance-none rounded-sm border-0 bg-transparent px-0 pb-1.5 text-left text-[14px] leading-[1.4] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wby-year)] motion-reduce:transition-none",
                linkedAdoption ? "pt-0" : "pt-[5px]"
              )}
            >
              <span
                ref={(el) => {
                  labelRefs.current[i] = el;
                }}
                className={cn(
                  "inline-block max-w-full text-[13px] leading-[1.3] transition-colors duration-200 [baseline-source:last] motion-reduce:transition-none",
                  active
                    ? "text-[var(--wby-fg)]"
                    : partnerIndex === activeIndex
                      ? "text-[var(--wby-t1)]"
                      : "text-[var(--wby-t2)]",
                  lane?.fits && "whitespace-nowrap",
                  lane?.elbow && "pl-5"
                )}
                style={lane?.fits ? { marginLeft: lane.labelLeft } : undefined}
              >
                {/* An unseen medium-weight copy shares the name's cell, so a
                    wrapped name is as tall at rest as when its lane is shown.
                    The name sits at the bottom of the cell, next to its bar. */}
                <span
                  data-label={label}
                  className="grid after:invisible after:font-medium after:content-[attr(data-label)] after:[grid-area:1/1]"
                >
                  <span
                    ref={(el) => {
                      textRefs.current[i] = el;
                    }}
                    className={cn(
                      "relative self-end justify-self-start [grid-area:1/1]",
                      active && "font-medium",
                      lane?.elbow && ELBOW_MARK
                    )}
                  >
                    {label}
                  </span>
                </span>
              </span>
              <span className="relative block h-4">
                {lane && (
                  <>
                    <i
                      className={cn(
                        "absolute top-1/2 -mt-[3px] h-1.5 min-w-2 rounded-[3px] transition-opacity duration-200 motion-reduce:transition-none",
                        active ? "opacity-100" : "opacity-75",
                        lane.open ? OPEN_BAR_MASK : DOT_GAP_MASK
                      )}
                      style={
                        {
                          left: percent(lane.from),
                          width: percent(lane.to - lane.from),
                          background: color,
                          "--wby-mx": percent(
                            (lane.median - lane.from) /
                              Math.max(1e-6, lane.to - lane.from)
                          ),
                        } as CSSProperties
                      }
                    />
                    <i
                      className="absolute top-1/2 -ml-1.5 -mt-1.5 size-3 rounded-full"
                      style={{ left: percent(lane.median), background: color }}
                    />
                  </>
                )}
              </span>
            </button>
          );
        })}
        {links.length > 0 && (
          <svg
            aria-hidden
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
          >
            {links.map((link) => (
              <path
                key={link.id}
                d={link.d}
                fill="none"
                strokeWidth={1.5}
                className={cn(
                  "transition-[stroke] duration-200 motion-reduce:transition-none",
                  link.active
                    ? "[stroke:rgba(var(--wby-ink),.8)]"
                    : "[stroke:rgba(var(--wby-ink),.4)]"
                )}
              />
            ))}
          </svg>
        )}
      </div>
      <div
        aria-hidden
        className="relative h-[30px] border-t-[1.5px] border-[rgba(var(--wby-ink),.28)] text-[11px] tabular-nums leading-[1.2] text-[var(--wby-t2)]"
      >
        <span ref={axisLabelRef} className="invisible absolute left-0 top-0">
          {LANE_YEARS[0]}
        </span>
        {position &&
          years.map((year, i) => {
            const tick = ticks[i];
            return (
              <span
                key={year}
                className={cn(
                  "absolute top-0 whitespace-nowrap pt-[9px] before:absolute before:top-0 before:h-[5px] before:border-l before:border-[rgba(var(--wby-ink),.4)] before:content-['']",
                  tick?.align === "start" && "before:left-0",
                  tick?.align === "center" &&
                    "-translate-x-1/2 before:left-1/2",
                  tick?.align === "end" && "-translate-x-full before:left-full",
                  tick?.hidden && "text-transparent"
                )}
                style={{ left: percent(position(year)) }}
              >
                {year}
              </span>
            );
          })}
      </div>
    </div>
  );
};

export default SwimlaneChart;
