"use client";

import { useTranslations } from "next-intl";
import { ReactNode, useRef, useState } from "react";

import cn from "@/utils/core/cn";

import { TakeawayHeader, TakeawayText, TakeawayView } from "./takeaway_header";
import { DISEASE_NAME_KEYS } from "../../config/diseases";
import { GhmValueKey } from "../../config/questions";

// Phones swipe through the takeaways one card at a time, the next one peeking in, each card
// ending in its own chart. The grid row gives every card the tallest one's height.
export function TakeawayDeck({
  takeaways,
  charts,
}: {
  takeaways: TakeawayView[];
  charts: Partial<Record<GhmValueKey, ReactNode>>;
}) {
  const t = useTranslations();
  const deckRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  const updateIndex = () => {
    const deck = deckRef.current;
    const first = deck?.firstElementChild;
    const second = first?.nextElementSibling;
    if (!deck || !(first instanceof HTMLElement)) return;
    const step =
      second instanceof HTMLElement
        ? second.offsetLeft - first.offsetLeft
        : first.offsetWidth;
    setIndex(Math.round(deck.scrollLeft / step));
  };

  const goTo = (target: number) => {
    const card = deckRef.current?.children[target];
    if (!(card instanceof HTMLElement)) return;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    card.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "nearest",
      inline: "start",
    });
  };

  return (
    <div className="md:hidden print:hidden">
      <div
        ref={deckRef}
        onScroll={updateIndex}
        className="relative -mx-5 grid snap-x snap-mandatory scroll-px-5 auto-cols-[calc(100%-2.25rem)] grid-flow-col gap-2 overflow-x-auto overscroll-x-contain px-5 no-scrollbar"
      >
        {takeaways.map((takeaway) => (
          <div
            key={takeaway.id}
            className="flex snap-start flex-col rounded-lg border border-blue-300 bg-blue-100 px-4 pb-3 pt-2 dark:border-blue-300-dark dark:bg-blue-100-dark"
          >
            <TakeawayHeader takeaway={takeaway} />
            <TakeawayText>{takeaway.content}</TakeawayText>
            <div className="mt-auto">{charts[takeaway.lead]}</div>
          </div>
        ))}
      </div>
      {takeaways.length > 1 && (
        <div className="mt-1.5 flex justify-center">
          {takeaways.map((takeaway, dotIndex) => (
            <button
              key={takeaway.id}
              type="button"
              onClick={() => goTo(dotIndex)}
              aria-label={takeaway.diseases
                .map((disease) => t(DISEASE_NAME_KEYS[disease]))
                .join(", ")}
              aria-current={dotIndex === index}
              className="flex h-6 w-3 items-center justify-center"
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  dotIndex === index
                    ? "bg-blue-700 dark:bg-blue-700-dark"
                    : "bg-blue-400 dark:bg-blue-400-dark"
                )}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
