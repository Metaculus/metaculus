"use client";

import { useTranslations } from "next-intl";

import cn from "@/utils/core/cn";

import OverviewChart from "../components/overview_chart";
import { WORLD_BY_YEAR_THEME_CLASSNAME } from "../components/theme";
import { useWorldData } from "../components/world_data_provider";
import { HALF_SHARE, LATE_SHARE } from "../helpers/overview";

export function OverviewSection() {
  const t = useTranslations();
  const {
    overviewChart: { brackets },
  } = useWorldData();
  const gapAt = (share: number) =>
    brackets.find((bracket) => bracket.share === share)?.years;
  const halfGap = gapAt(HALF_SHARE);
  const lateGap = gapAt(LATE_SHARE);
  // The body's second sentence is a claim about the data, so it is only made
  // when the data bears it out.
  const gaps = halfGap != null && lateGap != null ? "known" : "unknown";

  return (
    <section
      className={cn(
        WORLD_BY_YEAR_THEME_CLASSNAME,
        "bg-[var(--wby-bg)] font-sans text-[14px] text-[var(--wby-fg3)]"
      )}
    >
      <div className="mx-auto w-full max-w-[1280px] px-[var(--wby-pad)] pt-3">
        <div className="mx-auto grid max-w-[720px] grid-cols-2 items-start gap-x-10 gap-y-8 pb-24 pt-11 max-[799px]:grid-cols-1 max-[720px]:max-w-none max-[720px]:pb-16">
          <div className="min-w-0">
            <h2 className="m-0 mb-[26px] text-[clamp(26px,2.6vw,34px)] font-normal leading-[1.1] tracking-[-0.015em] text-[var(--wby-fg)] [text-wrap:balance]">
              {t("worldByYearOverviewHeading")}
            </h2>
            <p className="m-0 text-[17px] leading-[1.6] text-[var(--wby-fg2)] [text-wrap:pretty]">
              {t("worldByYearOverviewBody", {
                gaps,
                halfGap: halfGap ?? 0,
                lateGap: lateGap ?? 0,
              })}
            </p>
          </div>
          <OverviewChart />
        </div>
      </div>
    </section>
  );
}
