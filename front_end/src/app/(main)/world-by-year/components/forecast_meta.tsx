"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { FC } from "react";

import cn from "@/utils/core/cn";

import { LongArrowIcon } from "./icons";
import { useWorldFormatters } from "./use_world_formatters";
import { WorldQuestion } from "../data/questions";

type Props = {
  question: WorldQuestion;
  className?: string;
  valueClassName: string;
};

// Median date and forecaster count, shared by the forecast cards and the
// forecast overlay.
const ForecastMeta: FC<Props> = ({ question, className, valueClassName }) => {
  const t = useTranslations();
  const { formatDate, formatCount } = useWorldFormatters();
  const forecasters = formatCount(question.forecasters);

  const cells = [
    {
      label: t("worldByYearMedianDate"),
      value: formatDate(question.median),
    },
    {
      label: t("worldByYearForecasters"),
      value: question.metaculusId ? (
        <Link
          href={`/questions/${question.metaculusId}/`}
          target="_blank"
          rel="noopener"
          aria-label={t("worldByYearOpenMetaculusQuestion", {
            count: forecasters,
            id: String(question.metaculusId),
          })}
          className="relative z-[1] text-inherit underline decoration-transparent decoration-1 underline-offset-[.18em] transition-[text-decoration-color] duration-200 hover:decoration-[rgba(var(--wby-ink),.45)]"
        >
          {forecasters}
          <LongArrowIcon
            direction="right"
            className="ml-[3px] inline size-[.8em] align-[-.05em]"
          />
        </Link>
      ) : (
        forecasters
      ),
    },
  ];

  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-3 border-t border-[var(--wby-line)]",
        className
      )}
    >
      {cells.map((cell) => (
        <div key={cell.label}>
          <div className="mb-0.5 text-[11px] leading-[1.3] tracking-[.01em] text-[var(--wby-muted)]">
            {cell.label}
          </div>
          <div
            className={cn("tabular-nums text-[var(--wby-fg4)]", valueClassName)}
          >
            {cell.value}
          </div>
        </div>
      ))}
    </div>
  );
};

export default ForecastMeta;
