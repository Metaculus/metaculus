"use client";

import { useTranslations } from "next-intl";
import { FC } from "react";

import cn from "@/utils/core/cn";

import { useWorldFormatters } from "./use_world_formatters";
import { Period } from "../helpers/area_section";
import { yearRange } from "../helpers/forecast";

type Props = {
  periods: Period[];
};

// One block per period between forecasts crossing 50%.
const AreaNarrative: FC<Props> = ({ periods }) => {
  const t = useTranslations();
  const { sentenceGap } = useWorldFormatters();

  return (
    <div className="min-w-0 flex-[1_1_520px]">
      {periods.map((period, i) => (
        <div
          key={period.from}
          className={cn("max-w-[720px] text-[var(--wby-fg2)]", i > 0 && "mt-6")}
        >
          <h3 className="m-0 text-[20px] font-normal tabular-nums leading-[1.15] tracking-[-0.005em] text-[var(--wby-year)]">
            {yearRange(period.from, period.to)}
          </h3>
          <p className="mb-0 mt-2 text-[17px] leading-[1.6] tracking-[-0.005em] [text-wrap:pretty]">
            {period.textKeys.map((key) => t(key)).join(sentenceGap)}
          </p>
        </div>
      ))}
    </div>
  );
};

export default AreaNarrative;
