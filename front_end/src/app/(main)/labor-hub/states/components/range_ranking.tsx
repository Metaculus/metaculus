import cn from "@/utils/core/cn";

import { formatSignedPercent } from "../../jobs/helpers/format";
import { type ChangeValue, niceTicks } from "../helpers/levels";

export type RankingRow = {
  region: string;
  /** Shown name ("US" for the United States). */
  label: string;
  change: ChangeValue;
  kind: "state" | "us" | "other";
};

type Props = {
  rows: RankingRow[];
  likelyRangeLabel: string;
  /** Values are shares ("34.6%"), not changes ("+3.2%"). */
  share?: boolean;
  className?: string;
};

function formatValue(value: number, share: boolean, decimals = 1) {
  return share
    ? `${Number(value.toFixed(decimals))}%`
    : formatSignedPercent(value, decimals);
}

export function signTextClass(value: number | null | undefined) {
  if (value == null || value === 0)
    return "text-blue-700 dark:text-blue-700-dark";
  return value < 0
    ? "text-mc-option-2 dark:text-mc-option-2-dark"
    : "text-mc-option-3 dark:text-mc-option-3-dark";
}

function signBgClass(value: number, soft: boolean) {
  if (value === 0)
    return soft
      ? "bg-blue-700/30 dark:bg-blue-700-dark/30"
      : "bg-blue-700 dark:bg-blue-700-dark";
  if (value < 0)
    return soft
      ? "bg-mc-option-2/30 dark:bg-mc-option-2-dark/30"
      : "bg-mc-option-2 dark:bg-mc-option-2-dark";
  return soft
    ? "bg-mc-option-3/30 dark:bg-mc-option-3-dark/30"
    : "bg-mc-option-3 dark:bg-mc-option-3-dark";
}

const ROW_GRID =
  "grid grid-cols-[100px_minmax(0,1fr)_54px] items-center gap-x-2 xs:grid-cols-[108px_minmax(0,1fr)_58px]";

/** Every region's likely range (Q1–Q3) and median on one shared axis, lowest first. */
export function RangeRanking({
  rows,
  likelyRangeLabel,
  share = false,
  className,
}: Props) {
  if (rows.length === 0) return null;

  const ends = rows.flatMap(({ change }) => [
    change.lower ?? change.median,
    change.upper ?? change.median,
  ]);
  const ticks = niceTicks(Math.min(0, ...ends), Math.max(0, ...ends));
  const min = ticks[0] ?? 0;
  const max = ticks.at(-1) ?? 1;
  const pos = (value: number) => ((value - min) / (max - min || 1)) * 100;
  const single = rows.length === 1 ? rows[0] : null;
  // On phones with more than 4 ticks, every other one shows, counted from 0.
  const step = (ticks[1] ?? 1) - (ticks[0] ?? 0);
  const phoneTicks =
    ticks.length > 4
      ? ticks.filter((tick) => Math.round(tick / step) % 2 === 0)
      : ticks;

  return (
    <div className={cn("flex flex-col", className)}>
      {rows.map(({ region, label, change, kind }) => {
        const isState = kind === "state";
        const sign = share ? 0 : change.median;
        const lower = change.lower ?? change.median;
        const upper = change.upper ?? change.median;
        return (
          <div key={region} className={cn(ROW_GRID, "h-[26px]")}>
            <span
              className={cn(
                "truncate text-[13px]",
                isState
                  ? "font-bold text-blue-900 dark:text-blue-900-dark"
                  : kind === "us"
                    ? "font-semibold text-blue-800 dark:text-blue-800-dark"
                    : "text-blue-700 dark:text-blue-700-dark"
              )}
            >
              {label}
            </span>
            <span className="relative h-full">
              <span className="absolute inset-x-0 top-1/2 h-px bg-blue-300 dark:bg-blue-300-dark" />
              <span
                className="absolute inset-y-0 border-l border-dashed border-blue-600 dark:border-blue-600-dark"
                style={{ left: `${pos(0)}%` }}
              />
              <span
                className={cn(
                  "absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full",
                  isState
                    ? signBgClass(sign, true)
                    : kind === "us"
                      ? "bg-blue-500 dark:bg-blue-500-dark"
                      : "bg-blue-400 dark:bg-blue-400-dark"
                )}
                style={{
                  left: `${pos(lower)}%`,
                  width: `${Math.max(pos(upper) - pos(lower), 1)}%`,
                }}
              />
              <span
                className={cn(
                  "absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-gray-0 dark:ring-gray-0-dark",
                  isState
                    ? cn("size-3.5", signBgClass(sign, false))
                    : cn(
                        "size-2.5",
                        kind === "us"
                          ? "bg-blue-900 dark:bg-blue-900-dark"
                          : "bg-blue-600 dark:bg-blue-600-dark"
                      )
                )}
                style={{ left: `${pos(change.median)}%` }}
              />
            </span>
            <span
              className={cn(
                "text-right font-jetbrains-mono text-[13px] font-bold",
                isState
                  ? signTextClass(sign)
                  : "text-blue-800 dark:text-blue-800-dark"
              )}
            >
              {formatValue(change.median, share)}
            </span>
          </div>
        );
      })}

      {single ? (
        <div className={cn(ROW_GRID, "h-[22px]")}>
          <span className="text-xs text-blue-700 dark:text-blue-700-dark">
            {likelyRangeLabel}
          </span>
          <LikelyRange change={single.change} pos={pos} share={share} />
          <span />
        </div>
      ) : (
        <div className={cn(ROW_GRID, "h-5")}>
          <span />
          <span className="relative h-full text-[11px] text-gray-500 dark:text-gray-500-dark xs:text-xs">
            {ticks.map((tick) => (
              <span
                key={tick}
                className={cn(
                  "absolute top-1 -translate-x-1/2 whitespace-nowrap",
                  !phoneTicks.includes(tick) && "hidden xs:inline"
                )}
                style={{ left: `${pos(tick)}%` }}
              >
                {tick === 0 ? "0%" : formatValue(tick, share, 0)}
              </span>
            ))}
          </span>
          <span />
        </div>
      )}
    </div>
  );
}

function LikelyRange({
  change,
  pos,
  share,
}: {
  change: ChangeValue;
  pos: (value: number) => number;
  share: boolean;
}) {
  if (change.lower == null || change.upper == null) return <span />;
  const lowerText = formatValue(change.lower, share);
  const upperText = formatValue(change.upper, share);
  const close = pos(change.upper) - pos(change.lower) < 34;
  return (
    <span className="relative h-full font-jetbrains-mono text-[11px] font-bold text-blue-800 dark:text-blue-800-dark">
      {close ? (
        <span
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap"
          style={{ left: `${(pos(change.lower) + pos(change.upper)) / 2}%` }}
        >
          {`${lowerText} – ${upperText}`}
        </span>
      ) : (
        <>
          <span
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${pos(change.lower)}%` }}
          >
            {lowerText}
          </span>
          <span
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${pos(change.upper)}%` }}
          >
            {upperText}
          </span>
        </>
      )}
    </span>
  );
}
