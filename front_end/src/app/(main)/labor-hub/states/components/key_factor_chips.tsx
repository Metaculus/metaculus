import { getTranslations } from "next-intl/server";

import cn from "@/utils/core/cn";

import {
  type KeyFactorDirection,
  type KeyFactorStrength,
  type StateKeyFactor,
} from "../data/key_factors";

/*
 * Autocast's key factor chip, as its phone readout draws it: the pull gauge
 * in the chip's round end, then the claim. Sizes and colors are copied from
 * autocast-app (design-system.css, `.chip--factor.chip--whole` and "THE PULL
 * GAUGE"; PullGauge.tsx). The claim wraps rather than cuts, since nothing
 * here opens to show the rest.
 */

/** The ring is 270 of 360 degrees (75 of a pathLength of 100); the arc fills a third of it per step of strength. */
const RING = 75;
const ARC: Record<KeyFactorStrength, number> = {
  low: 25,
  medium: 50,
  high: 75,
};

const PULL_STROKE: Record<KeyFactorDirection, string> = {
  up: "stroke-[#98AB98] dark:stroke-[#7DAD80]",
  down: "stroke-[#D89292]",
  uncertain: "stroke-[#758EA9] dark:stroke-[#718EA8]",
};

const PULL_FILL: Record<KeyFactorDirection, string> = {
  up: "fill-[#98AB98] dark:fill-[#7DAD80]",
  down: "fill-[#D89292]",
  uncertain: "fill-[#758EA9] dark:fill-[#718EA8]",
};

/** Phosphor bold arrows (@phosphor-icons/core 2.1.1), as Autocast pastes them. */
const ARROW: Record<KeyFactorDirection, string> = {
  up: "M208.49,120.49a12,12,0,0,1-17,0L140,69V216a12,12,0,0,1-24,0V69L64.49,120.49a12,12,0,0,1-17-17l72-72a12,12,0,0,1,17,0l72,72A12,12,0,0,1,208.49,120.49Z",
  down: "M208.49,152.49l-72,72a12,12,0,0,1-17,0l-72-72a12,12,0,0,1,17-17L116,187V40a12,12,0,0,1,24,0V187l51.51-51.52a12,12,0,0,1,17,17Z",
  uncertain:
    "M168.49,191.51a12,12,0,0,1,0,17l-32,32a12,12,0,0,1-17,0l-32-32a12,12,0,0,1,17-17L116,203V53L104.49,64.49a12,12,0,1,1-17-17l32-32a12,12,0,0,1,17,0l32,32a12,12,0,0,1-17,17L140,53V203l11.51-11.52A12,12,0,0,1,168.49,191.51Z",
};

const DIRECTION_KEY = {
  up: "laborHubStateKeyFactorUp",
  down: "laborHubStateKeyFactorDown",
  uncertain: "laborHubStateKeyFactorUncertain",
} as const;

function PullGauge({
  direction,
  strength,
}: Pick<StateKeyFactor, "direction" | "strength">) {
  const arc = strength ? ARC[strength] : 0;
  return (
    <span
      aria-hidden="true"
      className="relative inline-grid size-[2em] flex-none place-items-center"
    >
      {/* Turned so the ring's gap faces down. */}
      <svg
        viewBox="0 0 24 24"
        focusable="false"
        className="absolute inset-0 size-full rotate-[135deg] overflow-visible"
      >
        <circle
          cx="12"
          cy="12"
          r="10"
          pathLength={100}
          strokeDasharray={`${RING} 100`}
          strokeWidth={3.5}
          className="fill-none stroke-[#EFF4F4] dark:stroke-[#2F4155]"
        />
        {arc > 0 && (
          <circle
            cx="12"
            cy="12"
            r="10"
            pathLength={100}
            strokeDasharray={`${arc} 100`}
            strokeWidth={3.5}
            className={cn("fill-none", PULL_STROKE[direction])}
          />
        )}
      </svg>
      <svg
        viewBox="0 0 256 256"
        focusable="false"
        className={cn("relative size-[0.75em]", PULL_FILL[direction])}
      >
        <path d={ARROW[direction]} />
      </svg>
    </span>
  );
}

export async function KeyFactorChips({
  factors,
}: {
  factors: StateKeyFactor[];
}) {
  const t = await getTranslations();

  return (
    <div className="flex flex-col gap-2.5">
      <h3 className="m-0 text-xs font-semibold uppercase tracking-[0.08em] text-blue-700 dark:text-blue-700-dark">
        {t("laborHubStateKeyFactors")}
      </h3>
      <ul className="m-0 flex list-none flex-wrap items-center gap-x-2 gap-y-3 p-0">
        {factors.map((factor) => (
          <li key={factor.text} className="flex min-w-0 max-w-full">
            <span className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-full border border-[#D8D8DB] bg-gray-0 py-2 pl-2 pr-6 text-left text-[13px] leading-[1.35] text-[#262837] dark:border-[#414349] dark:bg-gray-0-dark dark:text-[#F2F3F7]">
              <PullGauge
                direction={factor.direction}
                strength={factor.strength}
              />
              <span className="min-w-0">
                {factor.text}
                <span className="sr-only">
                  {`. ${t(DIRECTION_KEY[factor.direction])}`}
                </span>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
