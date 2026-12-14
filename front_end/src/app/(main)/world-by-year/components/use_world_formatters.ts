"use client";

import { useLocale } from "next-intl";
import { useMemo } from "react";

import { todayAsYear } from "../helpers/area_section";
import { medianDate } from "../helpers/forecast";

export const useWorldFormatters = () => {
  const locale = useLocale();
  return useMemo(() => {
    const date = new Intl.DateTimeFormat(locale, {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
    const count = new Intl.NumberFormat(locale);
    const age = new Intl.RelativeTimeFormat(locale, { numeric: "always" });
    const thisMonth = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    return {
      // Chinese sentences run on without a space.
      sentenceGap: locale.startsWith("zh") ? "" : " ",
      formatDate: (median: number) => date.format(medianDate(median)),
      formatCount: (value: number) => count.format(value),
      // How long ago a fractional year was, in months and then in years.
      formatAge: (year: number) => {
        const months = Math.round((todayAsYear() - year) * 12);
        if (months < 1) return thisMonth.format(0, "month");
        return months < 12
          ? age.format(-months, "month")
          : age.format(-Math.round(months / 12), "year");
      },
    };
  }, [locale]);
};
