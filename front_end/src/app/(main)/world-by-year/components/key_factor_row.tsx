"use client";

import { useTranslations } from "next-intl";
import { FC } from "react";

import VerticalImpactBar from "@/app/(main)/questions/[id]/components/key_factors/item_view/vertical_impact_bar";
import { StrengthValues } from "@/types/comment";

import { KEY_FACTOR_COLOR } from "./theme";
import { KeyFactor } from "../data/questions";

// As on a date question's page: a factor that brings the date forward fills
// the bar downward, one that pushes it back fills it upward.
const IMPACT_DIRECTION = { earlier: "decrease", later: "increase" } as const;
const IMPACT_STRENGTH = {
  1: StrengthValues.LOW,
  2: StrengthValues.MEDIUM,
  3: StrengthValues.HIGH,
} as const;

// One claim next to the platform's own impact bar.
const KeyFactorRow: FC<{ factor: KeyFactor }> = ({ factor }) => {
  const t = useTranslations();

  return (
    <li className="flex gap-3 border-t border-[var(--wby-line)] py-2.5 first:border-t-0 first:pt-0.5">
      <VerticalImpactBar
        direction={IMPACT_DIRECTION[factor.direction]}
        strength={IMPACT_STRENGTH[factor.strength]}
      />
      {/* Two lines at least, so each half of the bar has room for its arrow. */}
      <p className="m-0 min-h-10 min-w-0 flex-1 text-[14px] leading-[1.45] text-[var(--wby-fg)]">
        {factor.text}
        {/* No-break space: the direction never wraps onto a line of its own. */}
        {"\u00a0"}
        <span
          className="ml-0.5 whitespace-nowrap text-[12px] font-medium"
          style={{ color: KEY_FACTOR_COLOR[factor.direction] }}
        >
          {t(
            factor.direction === "earlier"
              ? "worldByYearKeyFactorEarlier"
              : "worldByYearKeyFactorLater"
          )}
        </span>
      </p>
    </li>
  );
};

export default KeyFactorRow;
