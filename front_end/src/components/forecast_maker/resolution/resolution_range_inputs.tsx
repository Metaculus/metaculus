"use client";
import { useLocale, useTranslations } from "next-intl";
import { FC, useState } from "react";

import Button from "@/components/ui/button";
import Checkbox from "@/components/ui/checkbox";
import DatetimeUtc from "@/components/ui/datetime_utc";
import { Input } from "@/components/ui/form_field";
import { QuestionType, Scaling } from "@/types/question";
import { scaleInternalLocation, unscaleNominalLocation } from "@/utils/math";

type CalendarUnit = "day" | "month" | "year";

/**
 * The UTC calendar day, month or year containing `value`, as [start, next start)
 */
export function getCalendarUnitBounds(
  value: string,
  unit: CalendarUnit
): { lower: string; upper: string } | null {
  const date = new Date(value);
  if (isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const ranges: Record<CalendarUnit, [number, number]> = {
    day: [Date.UTC(year, month, day), Date.UTC(year, month, day + 1)],
    month: [Date.UTC(year, month, 1), Date.UTC(year, month + 1, 1)],
    year: [Date.UTC(year, 0, 1), Date.UTC(year + 1, 0, 1)],
  };
  const [start, end] = ranges[unit];
  return {
    lower: new Date(start).toISOString(),
    upper: new Date(end).toISOString(),
  };
}

type RangeQuestionType = QuestionType.Numeric | QuestionType.Date;

// bound strings to the scale of `Scaling` (dates in epoch seconds)
function toScaledLocation(value: string, questionType: RangeQuestionType) {
  return questionType === QuestionType.Date
    ? new Date(value).getTime() / 1000
    : Number(value);
}

function fromScaledLocation(location: number, questionType: RangeQuestionType) {
  return questionType === QuestionType.Date
    ? new Date(location * 1000).toISOString()
    : String(location);
}

export type RangeResolutionError =
  | "rangeResolutionMissingValue"
  | "rangeResolutionOutsideRange"
  | "rangeResolutionInvalidOrder"
  | "rangeResolutionTooNarrow";

/**
 * Why these bounds can't be submitted, as a message key, or null if they can
 * (or aren't complete yet). The backend enforces all but the minimum width.
 */
export function getRangeResolutionError({
  questionType,
  scaling,
  inboundOutcomeCount,
  resolutionValue,
  lower,
  upper,
}: {
  questionType: RangeQuestionType;
  scaling: Scaling;
  inboundOutcomeCount: number;
  resolutionValue?: string;
  lower?: string;
  upper?: string;
}): RangeResolutionError | null {
  // the nominal value is still what the question displays, so it's required
  if (!resolutionValue) return "rangeResolutionMissingValue";
  if (!lower || !upper) return null;
  const { range_min, range_max } = scaling;
  const low = toScaledLocation(lower, questionType);
  const high = toScaledLocation(upper, questionType);
  const value = toScaledLocation(resolutionValue, questionType);
  if (range_min === null || range_max === null) return null;
  // written so that NaN fails too
  if (!(range_min <= low && high <= range_max)) {
    return "rangeResolutionOutsideRange";
  }
  if (!(low <= value && value <= high && low < high)) {
    return "rangeResolutionInvalidOrder";
  }
  // One bin is 1 / inboundOutcomeCount of the internal [0, 1] scale, so on
  // log questions the minimum width in real units depends on where it sits.
  // The tolerance lets a range of exactly one bin through.
  const width =
    unscaleNominalLocation(high, scaling) -
    unscaleNominalLocation(low, scaling);
  if (width < 1 / inboundOutcomeCount - 1e-9) {
    return "rangeResolutionTooNarrow";
  }
  return null;
}

/**
 * The narrowest range containing the resolution value that passes the width
 * check, in the question's units (seconds for dates). On linear questions it's
 * one bin anywhere; on log questions it depends on the resolution value, so
 * it's null until there is one.
 */
export function getMinimumRangeWidth({
  questionType,
  scaling,
  inboundOutcomeCount,
  resolutionValue,
}: {
  questionType: RangeQuestionType;
  scaling: Scaling;
  inboundOutcomeCount: number;
  resolutionValue?: string;
}): number | null {
  const { range_min, range_max, zero_point } = scaling;
  if (range_min === null || range_max === null) return null;
  const bin = 1 / inboundOutcomeCount;
  if (zero_point === null) return (range_max - range_min) * bin;
  if (!resolutionValue) return null;
  const value = toScaledLocation(resolutionValue, questionType);
  const location = unscaleNominalLocation(value, scaling);
  if (!(location >= 0 && location <= 1)) return null;
  // bin density is monotonic, so the narrowest range ends or starts at value
  const widths: number[] = [];
  if (location - bin >= 0) {
    widths.push(value - scaleInternalLocation(location - bin, scaling));
  }
  if (location + bin <= 1) {
    widths.push(scaleInternalLocation(location + bin, scaling) - value);
  }
  return widths.length ? Math.min(...widths) : null;
}

function formatWidth(
  width: number,
  questionType: RangeQuestionType,
  locale: string
) {
  if (questionType === QuestionType.Numeric) {
    return new Intl.NumberFormat(locale, {
      maximumSignificantDigits: 3,
    }).format(width);
  }
  const units = [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
    ["second", 1],
  ] as const;
  const [unit, seconds] =
    units.find(([, seconds]) => width >= seconds) ?? units[3];
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay: "long",
    maximumFractionDigits: 1,
  }).format(width / seconds);
}

type Props = {
  questionType: RangeQuestionType;
  scaling: Scaling;
  minimumWidth: number | null;
  error: RangeResolutionError | null;
  resolutionValue?: string;
  enabled: boolean;
  lower?: string;
  upper?: string;
  onEnabledChange: (enabled: boolean) => void;
  onBoundsChange: (lower?: string, upper?: string) => void;
};

const ResolutionRangeInputs: FC<Props> = ({
  questionType,
  scaling,
  minimumWidth,
  error,
  resolutionValue,
  enabled,
  lower,
  upper,
  onEnabledChange,
  onBoundsChange,
}) => {
  const t = useTranslations();
  const locale = useLocale();
  // DatetimeUtc only reads its value on mount, so remount it on presets
  const [presetCount, setPresetCount] = useState(0);
  const { range_min, range_max } = scaling;

  // presets never extend past the question's range
  const clampToRange = ([low, high]: [string, string]): [string, string] => {
    const clamp = (bound: string) => {
      const location = toScaledLocation(bound, questionType);
      if (range_min !== null && location < range_min) {
        return fromScaledLocation(range_min, questionType);
      }
      if (range_max !== null && location > range_max) {
        return fromScaledLocation(range_max, questionType);
      }
      return bound;
    };
    return [clamp(low), clamp(high)];
  };

  const presets: { label: string; bounds: () => [string, string] | null }[] =
    questionType === QuestionType.Numeric
      ? [
          {
            label: "±0.5",
            bounds: () => {
              const value = Number(resolutionValue);
              if (!resolutionValue || isNaN(value)) return null;
              return [String(value - 0.5), String(value + 0.5)];
            },
          },
        ]
      : (
          [
            ["day", t("rangeResolutionPresetDay")],
            ["month", t("rangeResolutionPresetMonth")],
            ["year", t("rangeResolutionPresetYear")],
          ] as const
        ).map(([unit, label]) => ({
          label,
          bounds: () => {
            const bounds = resolutionValue
              ? getCalendarUnitBounds(resolutionValue, unit)
              : null;
            return bounds ? [bounds.lower, bounds.upper] : null;
          },
        }));

  return (
    <div className="flex flex-col gap-1 self-stretch text-left">
      <Checkbox
        checked={enabled}
        onChange={onEnabledChange}
        label={t("rangeResolutionToggle")}
        className="items-start"
        inputClassName="text-gray-900 dark:text-gray-900-dark"
      />
      <p className="m-0 pl-7 text-sm text-gray-700 dark:text-gray-700-dark">
        {t("rangeResolutionHelp")}
      </p>
      {enabled && (
        <div className="flex flex-col gap-2 pl-7 pt-1">
          {minimumWidth !== null && (
            <p className="m-0 text-sm text-gray-700 dark:text-gray-700-dark">
              {t(
                scaling.zero_point === null
                  ? "rangeResolutionMinWidth"
                  : "rangeResolutionMinWidthLog",
                { width: formatWidth(minimumWidth, questionType, locale) }
              )}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {presets.map(({ label, bounds }) => (
              <Button
                key={label}
                type="button"
                size="xs"
                variant="tertiary"
                disabled={!resolutionValue}
                onClick={() => {
                  const result = bounds();
                  if (result) {
                    onBoundsChange(...clampToRange(result));
                    setPresetCount((count) => count + 1);
                  }
                }}
              >
                {label}
              </Button>
            ))}
          </div>
          {questionType === QuestionType.Numeric ? (
            <>
              <label className="flex flex-col gap-1 text-sm">
                {t("rangeResolutionLowerBound")}
                <Input
                  type="number"
                  step="any"
                  className="max-w-xs bg-transparent"
                  min={range_min ?? undefined}
                  max={range_max ?? undefined}
                  value={lower ?? ""}
                  onChange={(event) =>
                    onBoundsChange(event.target.value, upper)
                  }
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                {t("rangeResolutionUpperBound")}
                <Input
                  type="number"
                  step="any"
                  className="max-w-xs bg-transparent"
                  min={range_min ?? undefined}
                  max={range_max ?? undefined}
                  value={upper ?? ""}
                  onChange={(event) =>
                    onBoundsChange(lower, event.target.value)
                  }
                />
              </label>
            </>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-sm">
                {t("rangeResolutionLowerBound")}
                <DatetimeUtc
                  utc
                  key={`lower-${presetCount}`}
                  className="bg-transparent pl-1"
                  defaultValue={lower}
                  onChange={(value) => onBoundsChange(value, upper)}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                {t("rangeResolutionUpperBound")}
                <DatetimeUtc
                  utc
                  key={`upper-${presetCount}`}
                  className="bg-transparent pl-1"
                  defaultValue={upper}
                  onChange={(value) => onBoundsChange(lower, value)}
                />
              </label>
            </>
          )}
          {error && (
            <p className="m-0 text-sm text-red-500 dark:text-red-500-dark">
              {t(error)}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default ResolutionRangeInputs;
