"use client";

import { faCircleInfo } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { isNil } from "lodash";
import { useTranslations } from "next-intl";
import { FC, useCallback, useMemo, useState } from "react";

import Slider from "@/components/sliders/slider";
import Checkbox from "@/components/ui/checkbox";
import Tooltip from "@/components/ui/tooltip";
import { useAuth } from "@/contexts/auth_context";
import cn from "@/utils/core/cn";

// Forecast.resilience is stored 0-1; the slider works in hundredths.
const SLIDER_SCALE = 100;
const DEFAULT_RESILIENCE = 0.5;

export type ResilienceState = {
  // checkbox: when false, no resilience is submitted
  enabled: boolean;
  // 0-1
  value: number;
  isDirty: boolean;
};

/**
 * Starts checked at the latest forecast's resilience, or unchecked (slider
 * faded at the default) when there is no forecast or it had no resilience.
 */
export const getInitialResilienceState = (
  latestResilience?: number | null
): ResilienceState => ({
  enabled: !isNil(latestResilience),
  value: latestResilience ?? DEFAULT_RESILIENCE,
  isDirty: false,
});

/** Whether the current user has the resilience input turned on in settings. */
export const useIsResilienceInputEnabled = () => {
  const { user } = useAuth();
  return !!user?.show_resilience_input;
};

/**
 * The value to send as ForecastPayload.resilience. Nothing is sent while the
 * setting is off or the checkbox is unchecked.
 */
export const getResiliencePayload = (
  state: ResilienceState,
  isInputEnabled: boolean
): number | undefined =>
  isInputEnabled && state.enabled
    ? Math.round(state.value * SLIDER_SCALE) / SLIDER_SCALE
    : undefined;

/**
 * A reaffirm resubmits the latest forecast unchanged, so it keeps that
 * forecast's resilience (only while the setting is on).
 */
export const getReaffirmResilience = (
  latestResilience: number | null | undefined,
  isInputEnabled: boolean
): number | undefined =>
  isInputEnabled && !isNil(latestResilience) ? latestResilience : undefined;

/** State for a forecast maker with a single resilience input. */
export const useResilienceState = (latestResilience?: number | null) => {
  const isInputEnabled = useIsResilienceInputEnabled();
  const [state, setState] = useState<ResilienceState>(() =>
    getInitialResilienceState(latestResilience)
  );

  // re-sync after a submit brings back a new latest forecast (state adjusted
  // during render, as React recommends, rather than in an effect)
  const [syncedLatest, setSyncedLatest] = useState(latestResilience);
  if (syncedLatest !== latestResilience) {
    setSyncedLatest(latestResilience);
    setState(getInitialResilienceState(latestResilience));
  }

  const reset = useCallback(() => {
    setState(getInitialResilienceState(latestResilience));
  }, [latestResilience]);

  const clearDirty = useCallback(() => {
    setState((prev) => ({ ...prev, isDirty: false }));
  }, []);

  const payload = useMemo(
    () => getResiliencePayload(state, isInputEnabled),
    [state, isInputEnabled]
  );

  return {
    isInputEnabled,
    state,
    setState,
    reset,
    clearDirty,
    payload,
    // only counts toward "dirty" while the input is shown
    isDirty: isInputEnabled && state.isDirty,
  };
};

export const ResilienceInfoTooltip: FC<{ className?: string }> = ({
  className,
}) => {
  const t = useTranslations();
  return (
    <Tooltip
      tooltipContent={
        <span className="block max-w-xs text-sm">
          {t("resilienceHelpText")}
        </span>
      }
      className={cn("inline-flex", className)}
      renderInPortal
    >
      <span
        className="cursor-help px-1 text-blue-500 dark:text-blue-500-dark"
        aria-label={t("resilienceHelpText")}
        role="img"
      >
        <FontAwesomeIcon icon={faCircleInfo} />
      </span>
    </Tooltip>
  );
};

type Props = {
  state: ResilienceState;
  onChange: (state: ResilienceState) => void;
  disabled?: boolean;
  className?: string;
};

/**
 * Checkbox labelled "Resilience" with an (i) definition tooltip, beside a
 * slider that is faded and inactive while the checkbox is off.
 */
const ResilienceInput: FC<Props> = ({
  state,
  onChange,
  disabled = false,
  className,
}) => {
  const t = useTranslations();
  const sliderDisabled = disabled || !state.enabled;

  return (
    <div
      className={cn(
        "flex w-full flex-wrap items-center gap-x-3 gap-y-1",
        className
      )}
    >
      <div className="flex shrink-0 items-center">
        <Checkbox
          checked={state.enabled}
          onChange={(enabled) => onChange({ ...state, enabled, isDirty: true })}
          disabled={disabled}
          className="flex items-center p-1"
          inputClassName="text-gray-900 dark:text-gray-900-dark"
          label={t("resilience")}
        />
        <ResilienceInfoTooltip />
      </div>
      <div
        className={cn(
          "flex min-w-40 flex-1 items-center gap-3 transition-opacity",
          !state.enabled && "pointer-events-none opacity-35"
        )}
        aria-disabled={sliderDisabled}
      >
        <div className="flex-1 px-2">
          <Slider
            inputMin={0}
            inputMax={SLIDER_SCALE}
            step={1}
            defaultValue={Math.round(state.value * SLIDER_SCALE)}
            shouldSyncWithDefault
            onChange={(value) =>
              onChange({
                ...state,
                value: value / SLIDER_SCALE,
                isDirty: true,
              })
            }
            disabled={sliderDisabled}
          />
        </div>
        <span className="w-10 text-right text-sm tabular-nums text-gray-800 dark:text-gray-800-dark">
          {state.value.toFixed(2)}
        </span>
      </div>
    </div>
  );
};

export default ResilienceInput;
