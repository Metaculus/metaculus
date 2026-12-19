import { formatSignedPercent } from "../../jobs/helpers/format";
import { type ForecastUnit } from "../data/states";

export function formatForecastValue(
  value: number | null,
  unit: ForecastUnit,
  locale: string
): string {
  if (value == null) return "—";
  switch (unit) {
    case "percentChange":
      return formatSignedPercent(value);
    case "percent":
      return `${Number(value.toFixed(1))}%`;
    case "weeks":
      return new Intl.NumberFormat(locale, {
        maximumFractionDigits: 0,
      }).format(value);
  }
}
