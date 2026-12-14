"use client";

import { useTranslations } from "next-intl";
import { FC } from "react";

import cn from "@/utils/core/cn";

import StatementContent from "./statement_content";
import { WorldQuestion } from "../data/questions";

type Props = {
  statements: WorldQuestion[];
  activeIndex: number;
  areaTitle: string;
  onOpen: (questionId: string) => void;
};

// The statements share one grid cell, so the tallest sets the height and the
// statement on top and the distribution at the bottom never move.
const StatementDeck: FC<Props> = ({
  statements,
  activeIndex,
  areaTitle,
  onOpen,
}) => {
  const t = useTranslations();

  return (
    <div className="relative z-[2] min-w-0">
      <div
        role="group"
        aria-roledescription="carousel"
        aria-label={t("worldByYearStatementsLabel", { area: areaTitle })}
        className="grid h-full"
      >
        {statements.map((question, i) => {
          const active = i === activeIndex;
          return (
            <article
              key={question.id}
              aria-hidden={!active}
              inert={!active}
              className={cn(
                "flex min-h-[440px] min-w-0 flex-col px-10 pb-[11px] pt-6 [grid-area:1/1] max-[1100px]:px-[30px]",
                active
                  ? "visible opacity-100 transition-opacity duration-[220ms] ease-out motion-reduce:transition-none"
                  : "pointer-events-none invisible opacity-0"
              )}
            >
              <StatementContent question={question} onOpen={onOpen} />
            </article>
          );
        })}
      </div>
    </div>
  );
};

export default StatementDeck;
