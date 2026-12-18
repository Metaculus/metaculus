"use client";

import { useTranslations } from "next-intl";
import { FC, memo } from "react";

import cn from "@/utils/core/cn";

import ForecastDistribution from "./forecast_distribution";
import { OpenIcon } from "./icons";
import KindChip from "./kind_chip";
import { FOCUS_RING_CLASSNAME } from "./theme";
import { WorldQuestion } from "../data/questions";

type Props = {
  question: WorldQuestion;
  onOpen: (questionId: string) => void;
  // A card of the phone's deck rather than the desktop card's left column.
  swipe?: boolean;
};

// One statement: its chip row, the statement on top and the forecast's
// distribution at the bottom of whatever column holds it.
const StatementContent: FC<Props> = ({ question, onOpen, swipe = false }) => {
  const t = useTranslations();
  const title = t(question.headlineKey);
  const openLabel = t("worldByYearOpenForecastNamed", { title });

  return (
    <>
      <div className="flex items-center gap-2 text-[11px] font-medium leading-[1.3] tracking-[.01em]">
        <KindChip kind={question.kind} />
        {question.metaculusId && (
          <span className="min-w-0 truncate text-[var(--wby-t1)]">
            {t("worldByYearSourceMetaculus")}
          </span>
        )}
        {swipe ? (
          // A finger's tap area around the circle; the margins keep the row
          // as tall as the chip.
          <button
            type="button"
            aria-label={openLabel}
            onClick={() => onOpen(question.id)}
            className="group/open -my-2.5 -mr-2.5 ml-auto grid size-11 flex-none cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 text-[var(--wby-fg)] outline-none"
          >
            <span className="grid size-[26px] place-items-center rounded-full bg-[rgba(var(--wby-ink),.14)] group-focus-visible/open:outline group-focus-visible/open:outline-2 group-focus-visible/open:outline-offset-2 group-focus-visible/open:outline-[var(--wby-year)]">
              <OpenIcon className="size-3" />
            </span>
          </button>
        ) : (
          <button
            type="button"
            aria-label={openLabel}
            onClick={() => onOpen(question.id)}
            className={cn(
              FOCUS_RING_CLASSNAME,
              "ml-auto grid size-6 flex-none cursor-pointer place-items-center rounded-full border-0 bg-[rgba(var(--wby-ink),.16)] p-0 text-[var(--wby-fg)] transition-[background-color,transform] duration-150 ease-[cubic-bezier(.23,1,.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-px [@media(hover:hover)_and_(pointer:fine)]:hover:translate-x-px [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[rgba(var(--wby-ink),.26)]"
            )}
          >
            <OpenIcon className="size-3" />
          </button>
        )}
      </div>
      <p
        className={cn(
          "m-0 font-normal tracking-[-0.005em] text-[var(--wby-fg)]",
          swipe
            ? "pt-[18px] text-[25px] leading-[1.12]"
            : "pt-[22px] text-[clamp(26px,2.6vw,34px)] leading-[1.08]"
        )}
      >
        <button
          type="button"
          data-wby-primary
          onClick={() => onOpen(question.id)}
          aria-label={openLabel}
          className={cn(
            "block cursor-pointer appearance-none rounded border-0 bg-transparent p-0 text-left text-inherit underline decoration-transparent decoration-1 underline-offset-[.18em] outline-none transition-[text-decoration-color] duration-200 [font:inherit] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--wby-year)]",
            // On a touch screen the hover would stick after the tap.
            swipe
              ? "[@media(hover:hover)]:hover:decoration-[rgba(var(--wby-ink),.45)]"
              : "hover:decoration-[rgba(var(--wby-ink),.45)]"
          )}
        >
          {title}
        </button>
      </p>
      <div className={cn("mt-auto", swipe ? "pt-[22px]" : "pt-[26px]")}>
        <ForecastDistribution question={question} />
      </div>
    </>
  );
};

export default memo(StatementContent);
