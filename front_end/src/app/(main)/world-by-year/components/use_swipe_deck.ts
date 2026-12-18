"use client";

import {
  FocusEvent,
  KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";

import { prefersReducedMotion, swallowNextClick } from "../helpers/dom";

const DRAG_START_PX = 4;
const DRAG_STEP_PX = 40;
// Timeout for browsers without scrollend.
const SETTLE_MS = 600;

// What every swipe deck's scroller carries: it bleeds to the screen's edges,
// snaps each card to the page's left margin and still lets a drag that starts
// on a card scroll the page.
export const SWIPE_DECK_CLASSNAME =
  "mx-[calc(-1*var(--wby-pad))] snap-x snap-mandatory scroll-px-[var(--wby-pad)] gap-2.5 overflow-x-auto overflow-y-hidden overscroll-x-contain px-[var(--wby-pad)] outline-none [scrollbar-width:none] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--wby-year)] data-[loose]:snap-none [&::-webkit-scrollbar]:hidden touch-pan-x touch-pan-y";

export const SWIPE_DECK_GRAB_CLASSNAME =
  "cursor-grab data-[grabbing]:cursor-grabbing data-[grabbing]:select-none";

// The distance from one card's start to the next; 0 while the deck is not
// laid out or has a single card.
const stepOf = (deck: HTMLElement) => {
  const [first, second] = deck.children;
  return first instanceof HTMLElement && second instanceof HTMLElement
    ? second.offsetLeft - first.offsetLeft
    : 0;
};

type Options = {
  count: number;
  initialIndex?: number;
  onIndexChange: (index: number) => void;
};

// A row of cards swiped sideways on the browser's own scroll snapping. Each
// card is a child of the deck marked data-wby-slide, and snaps with
// scroll-snap-stop: always so a hard fling still turns one card. The button
// the arrow keys focus on each card is marked data-wby-primary.
export const useSwipeDeck = ({
  count,
  initialIndex = 0,
  onIndexChange,
}: Options) => {
  const deckRef = useRef<HTMLDivElement>(null);
  // The card the deck is on, as last reported or as last told.
  const indexRef = useRef(initialIndex);
  // Rapid key presses advance from the requested card while scrolling catches up.
  const targetRef = useRef<number | null>(null);
  const targetTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const single = count === 1;

  const clampIndex = useCallback(
    (index: number) => Math.max(0, Math.min(count - 1, index)),
    [count]
  );

  const scrollToCard = useCallback(
    (index: number, smooth: boolean) => {
      const deck = deckRef.current;
      if (!deck) return;
      deck.scrollTo({
        left: clampIndex(index) * stepOf(deck),
        behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto",
      });
    },
    [clampIndex]
  );

  const releaseTarget = useCallback(() => {
    clearTimeout(targetTimerRef.current);
    targetRef.current = null;
  }, []);

  // A card chosen from outside is put in place at once.
  const showCard = useCallback(
    (index: number) => {
      // An onIndexChange echoed by the parent must not interrupt the scroll.
      if (indexRef.current === index) return;
      releaseTarget();
      indexRef.current = index;
      scrollToCard(index, false);
    },
    [scrollToCard, releaseTarget]
  );

  useEffect(() => {
    const deck = deckRef.current;
    if (!deck) return;
    deck.addEventListener("scrollend", releaseTarget);
    deck.addEventListener("pointerdown", releaseTarget);
    deck.addEventListener("wheel", releaseTarget, { passive: true });
    return () => {
      releaseTarget();
      deck.removeEventListener("scrollend", releaseTarget);
      deck.removeEventListener("pointerdown", releaseTarget);
      deck.removeEventListener("wheel", releaseTarget);
    };
  }, [releaseTarget]);

  // The cards' width follows the window's, and with it where each one snaps.
  useLayoutEffect(() => {
    const deck = deckRef.current;
    if (!deck) return;
    let step = stepOf(deck);
    const observer = new ResizeObserver(() => {
      const next = stepOf(deck);
      if (next !== step) {
        step = next;
        deck.scrollLeft = indexRef.current * next;
      }
    });
    observer.observe(deck);
    return () => observer.disconnect();
  }, []);

  // A mouse drags the deck like a finger; touch and pen use the scroller
  // itself. The click that ends a drag is swallowed so it opens nothing.
  useEffect(() => {
    const deck = deckRef.current;
    if (!deck || single) return;
    let drag: {
      pointerId: number;
      x: number;
      scrollLeft: number;
      index: number;
    } | null = null;
    let moved = false;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    // Snapping stays off until the glide to the card is over, or the browser
    // would jump to the nearest card first.
    const settle = () => {
      clearTimeout(settleTimer);
      deck.removeEventListener("scrollend", settle);
      deck.removeAttribute("data-loose");
    };
    const onDown = (event: PointerEvent) => {
      if (drag || event.pointerType !== "mouse" || event.button) return;
      drag = {
        pointerId: event.pointerId,
        x: event.clientX,
        scrollLeft: deck.scrollLeft,
        index: indexRef.current,
      };
      moved = false;
    };
    const onMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.x;
      if (!moved && Math.abs(dx) > DRAG_START_PX) {
        moved = true;
        settle();
        deck.setAttribute("data-loose", "");
        deck.setAttribute("data-grabbing", "");
      }
      if (moved) deck.scrollLeft = drag.scrollLeft - dx;
    };
    const onUp = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.x;
      const { index } = drag;
      drag = null;
      if (!moved) return;
      deck.removeAttribute("data-grabbing");
      swallowNextClick(deck);
      deck.addEventListener("scrollend", settle);
      settleTimer = setTimeout(settle, SETTLE_MS);
      scrollToCard(
        dx < -DRAG_STEP_PX ? index + 1 : dx > DRAG_STEP_PX ? index - 1 : index,
        true
      );
    };
    deck.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      settle();
      deck.removeAttribute("data-grabbing");
      deck.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [single, scrollToCard]);

  // The index follows the finger, not only where it lands.
  const onScroll = () => {
    const deck = deckRef.current;
    const step = deck ? stepOf(deck) : 0;
    if (!deck || !step) return;
    const index = clampIndex(Math.round(deck.scrollLeft / step));
    if (index !== indexRef.current) {
      indexRef.current = index;
      onIndexChange(index);
    }
  };

  const requestCard = (index: number) => {
    if (index === (targetRef.current ?? indexRef.current)) return;
    clearTimeout(targetTimerRef.current);
    targetRef.current = index;
    if (!("onscrollend" in window)) {
      targetTimerRef.current = setTimeout(releaseTarget, SETTLE_MS);
    }
    scrollToCard(index, true);
  };

  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    const deck = deckRef.current;
    const card = event.target.closest("[data-wby-slide]");
    if (!deck || !card) return;
    const index = Array.from(deck.children).indexOf(card);
    if (index >= 0) requestCard(index);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const deck = deckRef.current;
    if (!deck) return;
    const index = clampIndex(
      (targetRef.current ?? indexRef.current) +
        (event.key === "ArrowRight" ? 1 : -1)
    );
    requestCard(index);
    deck.children[index]
      ?.querySelector<HTMLElement>("[data-wby-primary]")
      ?.focus({ preventScroll: true });
  };

  return { deckRef, showCard, onScroll, onFocus, onKeyDown };
};
