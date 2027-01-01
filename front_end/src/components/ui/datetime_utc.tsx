"use client";
import { format, parseISO } from "date-fns";
import { fromZonedTime } from "date-fns-tz";
import { isNil } from "lodash";
import { useTranslations } from "next-intl";
import React, { ChangeEvent, forwardRef, useEffect, useState } from "react";

import { Input, InputProps } from "@/components/ui/form_field";
import { logError } from "@/utils/core/errors";

interface DatetimeUtcProps extends Omit<InputProps, "onChange"> {
  defaultValue?: string;
  onChange?: (value: string | undefined) => void;
  onError?: (error: unknown) => void;
  withFormValidation?: boolean;
  className?: string;
  withTimezoneMessage?: boolean;
  // render and enter the datetime in UTC instead of the user's timezone
  utc?: boolean;
}

/**
 * Datetime input component which renders datetime in user's local timezone
 * but stores and accepts values in UTC format
 */
const DatetimeUtc = forwardRef<HTMLInputElement, DatetimeUtcProps>(
  (
    {
      defaultValue,
      onChange,
      onError,
      withFormValidation,
      className,
      withTimezoneMessage = true,
      utc = false,
      ...props
    },
    ref
  ) => {
    const t = useTranslations();
    const formatStr =
      props.type === "date" ? "yyyy-MM-dd" : "yyyy-MM-dd'T'HH:mm";
    const [localValue, setLocalValue] = useState<string>("");

    useEffect(() => {
      if (!isNil(defaultValue)) {
        // Convert stored UTC value to local time for rendering
        const localDate = parseISO(defaultValue);
        if (isNaN(localDate.getTime())) return;

        // formatInTimeZone goes through a local Date, which shifts times
        // that fall in a local DST gap, so read the UTC fields directly
        const localDateString = utc
          ? localDate.toISOString().slice(0, props.type === "date" ? 10 : 16)
          : format(localDate, formatStr);
        setLocalValue(localDateString);
      }
    }, [defaultValue, formatStr, props.type, utc]);

    const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
      const localDateString = event.target.value;
      setLocalValue(localDateString);

      try {
        // Convert local time to UTC for storage
        if (onChange) {
          if (!localDateString.trim()) {
            onChange(undefined);
            return;
          }

          // formatISO would emit a fractional-minute offset for historical
          // local-mean-time zones (e.g. year "0002" mid-typing), which
          // new Date() can't parse, so serialize as UTC instead
          const utcDateString = utc
            ? fromZonedTime(localDateString, "UTC").toISOString()
            : new Date(localDateString).toISOString();

          onChange(utcDateString);
        }
      } catch (e) {
        if (withFormValidation) {
          onChange?.(undefined);
          return;
        }

        logError(e, { payload: localDateString });
        onError && onError(e);
      }
    };

    const inputElement = (
      <Input
        ref={ref}
        type="datetime-local"
        defaultValue={localValue}
        max={props.type === "date" ? "9999-12-31" : "9999-12-31T23:59"}
        className={className}
        onChange={handleChange}
        onBlur={handleChange}
        {...props}
      />
    );

    return withTimezoneMessage ? (
      <div className="flex flex-col gap-1">
        {inputElement}
        <span className="text-center text-xs font-normal normal-case italic">
          {utc
            ? t("dateInputDetailsUtc")
            : t("dateInputDetails", { timezone: getTimezoneOffsetLabel() })}
        </span>
      </div>
    ) : (
      inputElement
    );
  }
);
DatetimeUtc.displayName = "DatetimeUtc";

const getTimezoneOffsetLabel = (): string => {
  const timezoneOffset = new Date().getTimezoneOffset() / -60;
  return `UTC${timezoneOffset >= 0 ? "+" : ""}${timezoneOffset}`;
};

export default DatetimeUtc;
