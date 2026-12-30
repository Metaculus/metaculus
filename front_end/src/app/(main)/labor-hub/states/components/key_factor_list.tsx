import { getTranslations } from "next-intl/server";

import cn from "@/utils/core/cn";

import {
  type KeyFactorDirection,
  type KeyFactorStrength,
  type StateKeyFactor,
} from "../data/key_factors";

/*
 * Autocast's bare phone chip: the pull gauge, then the claim, with nothing
 * around them. Sizes and colors are copied from autocast-app (tokens.css,
 * `.chip--bare` and "THE PULL GAUGE"; PullGauge.tsx). The claim wraps rather
 * than cuts, and has no underline, since nothing here opens to show more.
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

/** The arrow is text-sized, so it takes Autocast's ink variants of the pull colors (`--pull-*-ink`, 4.5:1 or better). */
const PULL_INK: Record<KeyFactorDirection, string> = {
  up: "fill-[#607560] dark:fill-[#C2DFC4]",
  down: "fill-[#AB5959] dark:fill-[#F9D2D2]",
  uncertain: "fill-[#4F6882] dark:fill-[#BFD4EC]",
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
  // A factor with no strength (the Pros didn't rank theirs) gets the whole
  // ring, faint and with no track under it, so its color still says which way
  // it pushes; a full-strength arc would claim more than the data does.
  const arc = strength ? ARC[strength] : RING;
  return (
    <span
      aria-hidden="true"
      className="relative inline-grid size-[1.6em] flex-none translate-y-[0.04em] place-items-center"
    >
      {/* Turned so the ring's gap faces down. */}
      <svg
        viewBox="0 0 24 24"
        focusable="false"
        className="absolute inset-0 size-full rotate-[135deg] overflow-visible"
      >
        {strength && (
          <circle
            cx="12"
            cy="12"
            r="10"
            pathLength={100}
            strokeDasharray={`${RING} 100`}
            strokeWidth={3.5}
            className="fill-none stroke-[#EFF4F4] dark:stroke-[#2F4155]"
          />
        )}
        <circle
          cx="12"
          cy="12"
          r="10"
          pathLength={100}
          strokeDasharray={`${arc} 100`}
          strokeWidth={3.5}
          className={cn(
            "fill-none",
            PULL_STROKE[direction],
            !strength && "opacity-60"
          )}
        />
      </svg>
      <svg
        viewBox="0 0 256 256"
        focusable="false"
        className={cn("relative size-[0.75em]", PULL_INK[direction])}
      >
        <path d={ARROW[direction]} />
      </svg>
    </span>
  );
}

export async function KeyFactorList({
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
      <ul className="m-0 flex list-none flex-wrap items-center gap-x-3.5 gap-y-2 p-0">
        {factors.map((factor) => (
          <li key={factor.text} className="flex min-w-0 max-w-full">
            <span className="inline-flex min-h-7 max-w-full items-center gap-1.5 py-px text-left text-[13px] leading-[1.35] text-[#262837] dark:text-[#F2F3F7]">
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
