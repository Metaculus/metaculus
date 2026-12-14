"use client";

import { useTranslations } from "next-intl";
import { FC } from "react";

import cn from "@/utils/core/cn";

import { LongArrowIcon } from "./icons";

const buttonClassName =
  "inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-[var(--wby-line2)] bg-transparent px-3 text-[14px] text-[var(--wby-fg)] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wby-year)] disabled:pointer-events-none disabled:opacity-30";

type Props = {
  index: number;
  total: number;
  onStep: (delta: -1 | 1) => void;
};

// The phone drawer's pinned foot; it stands in for the side arrows and the
// list.
const DrawerFoot: FC<Props> = ({ index, total, onStep }) => {
  const t = useTranslations();

  return (
    <div className="wby-deep-foot hidden grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-[var(--wby-line)] bg-[var(--wby-bg)] px-2.5 pb-[calc(8px+env(safe-area-inset-bottom,0px))] pt-2 max-[720px]:grid">
      <button
        type="button"
        aria-label={t("worldByYearPreviousForecast")}
        disabled={index === 0}
        onClick={() => onStep(-1)}
        className={cn(buttonClassName, "justify-self-start")}
      >
        <LongArrowIcon direction="left" className="size-3.5" />
        {t("worldByYearDeepPrevious")}
      </button>
      <span className="text-[13px] tabular-nums leading-[1.45] text-[var(--wby-t2)]">
        {t("worldByYearDeepPosition", {
          index: String(index + 1),
          total: String(total),
        })}
      </span>
      <button
        type="button"
        aria-label={t("worldByYearNextForecast")}
        disabled={index === total - 1}
        onClick={() => onStep(1)}
        className={cn(buttonClassName, "justify-self-end")}
      >
        {t("worldByYearDeepNext")}
        <LongArrowIcon direction="right" className="size-3.5" />
      </button>
    </div>
  );
};

export default DrawerFoot;
