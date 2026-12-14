"use client";

import { useTranslations } from "next-intl";
import { FC, useMemo, useState } from "react";

import cn from "@/utils/core/cn";

import KindChip from "./kind_chip";
import {
  GLASS_CARD_CLASSNAME,
  KIND_COLOR,
  TODAY_PILL_CLASSNAME,
} from "./theme";
import {
  SWIPE_DECK_CLASSNAME,
  SWIPE_DECK_GRAB_CLASSNAME,
  useSwipeDeck,
} from "./use_swipe_deck";
import { useWorldFormatters } from "./use_world_formatters";
import { useWorldData } from "./world_data_provider";
import { AREA_TITLE_KEYS, WorldQuestion } from "../data/questions";
import {
  heroPhoneMilestones,
  timelinePosition,
  todayToTheDay,
  YEAR_LABELS_SHORT,
} from "../helpers/forecast";
import { percent } from "../helpers/timeline_layout";

type Props = {
  onJump: (question: WorldQuestion) => void;
  className?: string;
};

// The phone hero: a few milestones, one large statement to a page, swiped
// sideways, over a line that shows every forecast as a mark with the mark of
// the page in view standing out. The line is only there to be looked at.
const HeroPages: FC<Props> = ({ onJump, className }) => {
  const t = useTranslations();
  const { questions } = useWorldData();
  const { formatDate } = useWorldFormatters();
  const [today] = useState(todayToTheDay);
  const [pageIndex, setPageIndex] = useState(0);
  const pages = useMemo(() => heroPhoneMilestones(questions), [questions]);
  const count = pages.length;
  const single = count === 1;
  const { deckRef, onScroll, onFocus, onKeyDown } = useSwipeDeck({
    count,
    onIndexChange: setPageIndex,
  });
  const current = pages[Math.min(pageIndex, count - 1)];

  if (!current) return null;

  return (
    <div className={cn("mt-2.5", className)}>
      <div
        ref={deckRef}
        role="group"
        aria-roledescription="carousel"
        aria-label={t("worldByYearMilestonesLabel", { count })}
        tabIndex={single ? undefined : 0}
        onScroll={onScroll}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        className={cn(
          SWIPE_DECK_CLASSNAME,
          "flex pb-[22px] focus-visible:-outline-offset-[3px]",
          !single && SWIPE_DECK_GRAB_CLASSNAME
        )}
      >
        {pages.map((question, i) => (
          <div
            key={question.id}
            data-wby-slide
            role="group"
            aria-roledescription="slide"
            aria-label={t("worldByYearStatementOf", {
              index: String(i + 1),
              total: String(count),
            })}
            className={cn(
              "flex flex-none snap-start snap-always",
              // The next page shows at the screen's edge.
              single ? "w-full" : "w-[calc(100%-30px)]"
            )}
          >
            <button
              type="button"
              onClick={() => onJump(question)}
              className={cn(
                GLASS_CARD_CLASSNAME,
                "relative flex min-w-0 flex-1 flex-col items-start rounded-[10px] px-4 pb-5 pt-4 text-left font-sans shadow-[0_8px_20px_var(--wby-glass-shadow)] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wby-year)]",
                // In a deck that can be dragged the page shows the hand.
                single ? "cursor-pointer" : "cursor-[inherit]"
              )}
            >
              <span
                className="relative z-[1] text-[19px] font-medium tabular-nums leading-[1.2]"
                style={{ color: KIND_COLOR[question.kind] }}
              >
                {formatDate(question.median)}
              </span>
              <span className="relative z-[1] mt-2.5 flex min-w-0 max-w-full items-center gap-2.5 font-medium tracking-[.01em]">
                <span className="flex-none text-[11px] leading-[1.3]">
                  <KindChip kind={question.kind} />
                </span>
                <span className="min-w-0 truncate text-[12px] text-[var(--wby-t3)]">
                  {t(AREA_TITLE_KEYS[question.area])}
                </span>
              </span>
              <span className="relative z-[1] mt-4 max-w-full text-[25px] font-normal leading-[1.2] tracking-[-0.012em] text-[var(--wby-fg)] [overflow-wrap:break-word] [text-wrap:pretty]">
                {t(question.headlineKey)}
              </span>
            </button>
          </div>
        ))}
        {/* Room for the last page to rest at the left margin like the others. */}
        {!single && <i className="w-5 flex-none" />}
      </div>
      {/* The line starts under the middle of the Today pill: the pill spans
          two equal columns and the line begins at the second. */}
      <div
        aria-hidden
        className="relative -mt-0.5 grid h-[76px] select-none grid-cols-[auto_auto_minmax(0,1fr)]"
      >
        <b
          className={cn(
            "z-[4] col-start-1 col-end-3 row-start-1 self-start justify-self-start",
            TODAY_PILL_CLASSNAME
          )}
        >
          {t("worldByYearToday")}
        </b>
        <div className="relative col-start-2 col-end-4 row-start-1">
          <i className="absolute inset-x-0 top-[33px] h-1.5 rounded-r-[3px] bg-[rgba(var(--wby-ink),.24)]" />
          <i className="absolute left-[-.6px] top-5 h-[30px] w-0 border-l-[1.25px] border-dashed border-[var(--wby-rule)]" />
          <div className="absolute inset-y-0 left-0 right-1.5">
            {questions.map((question) => {
              const cap = question.kind === "cap";
              const on = question === current;
              return (
                <i
                  key={question.id}
                  style={{
                    left: percent(timelinePosition(question.median, today)),
                    background: KIND_COLOR[question.kind],
                  }}
                  className={cn(
                    "absolute h-3 rounded-[1px] [transition:opacity_.15s_ease,transform_.15s_ease] motion-reduce:transition-none",
                    cap ? "top-[19px] origin-bottom" : "top-[41px] origin-top",
                    on
                      ? "z-[1] -ml-[1.5px] w-[3px] scale-y-[1.4] opacity-100"
                      : "-ml-px w-0.5 opacity-[var(--wby-mark-rest)]"
                  )}
                />
              );
            })}
            <i
              style={{
                left: percent(timelinePosition(current.median, today)),
                background: KIND_COLOR[current.kind],
              }}
              className="absolute top-9 z-[2] -ml-[5px] -mt-[5px] size-2.5 scale-[1.7] rounded-full shadow-[0_0_0_2px_var(--wby-bg)] [transition:left_.15s_ease] motion-reduce:transition-none"
            />
            {YEAR_LABELS_SHORT.map(
              (year, i) =>
                year > today && (
                  <span
                    key={year}
                    style={{ left: percent(timelinePosition(year, today)) }}
                    className={cn(
                      "absolute top-[58px] text-[11px] tabular-nums leading-[14px] text-[var(--wby-muted)]",
                      i === YEAR_LABELS_SHORT.length - 1
                        ? "-translate-x-full"
                        : "-translate-x-1/2"
                    )}
                  >
                    {year}
                  </span>
                )
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default HeroPages;
