import { FC, Ref } from "react";

import cn from "@/utils/core/cn";

import { LANE_YEARS, LaneAxis } from "../helpers/area_section";
import { percent } from "../helpers/timeline_layout";

type Props = {
  axis: LaneAxis | null;
  // The unseen label whose width the ticks are placed by.
  labelRef: Ref<HTMLSpanElement>;
  // The phone strip's row is shorter than the lanes'.
  compact?: boolean;
};

// The row of years under the area card's lanes and under the phone's strip.
const LaneAxisRow: FC<Props> = ({ axis, labelRef, compact }) => (
  <div
    aria-hidden
    className={cn(
      "relative border-t-[1.5px] border-[rgba(var(--wby-ink),.28)] text-[11px] tabular-nums leading-[1.2] text-[var(--wby-t2)]",
      compact ? "h-[26px]" : "h-[30px]"
    )}
  >
    <span ref={labelRef} className="invisible absolute left-0 top-0">
      {LANE_YEARS[0]}
    </span>
    {axis?.years.map((year, i) => {
      const tick = axis.ticks[i];
      return (
        <span
          key={year}
          className={cn(
            "absolute top-0 whitespace-nowrap before:absolute before:top-0 before:h-[5px] before:border-l before:border-[rgba(var(--wby-ink),.4)] before:content-['']",
            compact ? "pt-[7px]" : "pt-[9px]",
            tick?.align === "start" && "before:left-0",
            tick?.align === "center" && "-translate-x-1/2 before:left-1/2",
            tick?.align === "end" && "-translate-x-full before:left-full",
            tick?.hidden && "text-transparent"
          )}
          style={{ left: percent(axis.position(year)) }}
        >
          {year}
        </span>
      );
    })}
  </div>
);

export default LaneAxisRow;
