"use client";

import { useTranslations } from "next-intl";
import {
  CSSProperties,
  FC,
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";

import cn from "@/utils/core/cn";

import StatementContent from "./statement_content";
import { AREA_GLASS_CLASSNAME, AREA_GLASS_VEIL_CLASSNAME } from "./theme";
import {
  SWIPE_DECK_CLASSNAME,
  SWIPE_DECK_GRAB_CLASSNAME,
  useSwipeDeck,
} from "./use_swipe_deck";
import { Rgb } from "../data/area_sections";
import { WorldQuestion } from "../data/questions";
import { drawGlass } from "../helpers/glass";

type Props = {
  statements: WorldQuestion[];
  activeIndex: number;
  onActiveChange: (index: number) => void;
  areaTitle: string;
  palette: [Rgb, Rgb, Rgb];
  onOpen: (questionId: string) => void;
  // The band the cards' glass is copied from, and where the deck leaves the
  // painter for the band to call on each of its frames.
  bandRef: RefObject<HTMLCanvasElement | null>;
  paintGlassRef: RefObject<(() => void) | null>;
  className?: string;
};

// The area card on phones: one card per statement, swiped sideways on the
// browser's own scroll snapping, with the next card showing at the edge. All
// cards are as tall as the tallest, so nothing moves up or down between them.
const StatementSwipeDeck: FC<Props> = ({
  statements,
  activeIndex,
  onActiveChange,
  areaTitle,
  palette,
  onOpen,
  bandRef,
  paintGlassRef,
  className,
}) => {
  const t = useTranslations();
  const paintFrameRef = useRef(0);
  const count = statements.length;
  const single = count === 1;
  const swipe = useSwipeDeck({
    count,
    initialIndex: activeIndex,
    onIndexChange: onActiveChange,
  });
  const { deckRef, showCard } = swipe;

  // Only the cards that are on screen sideways are repainted.
  const paintGlass = useCallback(() => {
    const deck = deckRef.current;
    const band = bandRef.current;
    if (!deck || !band || !deck.clientWidth) return;
    Array.from(deck.children).forEach((card) => {
      const glass = card.firstElementChild;
      if (
        !(card instanceof HTMLElement) ||
        !(glass instanceof HTMLCanvasElement)
      ) {
        return;
      }
      const { left, right } = card.getBoundingClientRect();
      if (right > 0 && left < window.innerWidth) drawGlass(band, card, glass);
    });
  }, [deckRef, bandRef]);

  useEffect(() => {
    paintGlassRef.current = paintGlass;
    return () => {
      paintGlassRef.current = null;
      cancelAnimationFrame(paintFrameRef.current);
    };
  }, [paintGlassRef, paintGlass]);

  // A card chosen from outside, by the hero's jump or on the desktop card
  // before the window was narrowed, is put in place before it is painted.
  useLayoutEffect(() => {
    showCard(activeIndex);
  }, [activeIndex, showCard]);

  // The cards' width follows the window's, and with it the patch of the band
  // behind each.
  useLayoutEffect(() => {
    const deck = deckRef.current;
    if (!deck) return;
    const observer = new ResizeObserver(paintGlass);
    observer.observe(deck);
    return () => observer.disconnect();
  }, [deckRef, paintGlass]);

  // The strip and its counter follow the finger, not only where it lands.
  const onScroll = () => {
    swipe.onScroll();
    // The cards slide over a band that stays where it is.
    cancelAnimationFrame(paintFrameRef.current);
    paintFrameRef.current = requestAnimationFrame(paintGlass);
  };

  return (
    <div
      ref={deckRef}
      role="group"
      aria-roledescription="carousel"
      aria-label={t("worldByYearStatementsLabel", { area: areaTitle })}
      tabIndex={single ? undefined : 0}
      onScroll={onScroll}
      onFocus={swipe.onFocus}
      onKeyDown={swipe.onKeyDown}
      style={
        {
          "--wby-p0": palette[0].join(","),
          "--wby-p1": palette[1].join(","),
        } as CSSProperties
      }
      className={cn(
        SWIPE_DECK_CLASSNAME,
        // A scroller clips its cards' shadow, so the padding runs on past the
        // 22px to the strip for as far as the shadow reaches.
        "-mb-10 mt-5 pb-[62px]",
        !single && SWIPE_DECK_GRAB_CLASSNAME,
        className
      )}
    >
      {statements.map((question, i) => (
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
            AREA_GLASS_CLASSNAME,
            "flex shrink-0 grow-0 snap-start snap-always rounded-[18px]",
            // The next card shows 28px at the screen's edge.
            single ? "basis-full" : "basis-[calc(100%_+_var(--wby-pad)_-_38px)]"
          )}
        >
          <canvas
            aria-hidden
            className="pointer-events-none absolute inset-0 z-0 size-full"
          />
          <div aria-hidden className={AREA_GLASS_VEIL_CLASSNAME} />
          <div className="relative z-[2] flex min-w-0 flex-1 flex-col px-5 pb-4 pt-5">
            <StatementContent question={question} onOpen={onOpen} swipe />
          </div>
        </div>
      ))}
    </div>
  );
};

export default StatementSwipeDeck;
