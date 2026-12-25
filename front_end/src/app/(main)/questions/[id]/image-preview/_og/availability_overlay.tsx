import { ForecastAvailability } from "@/types/question";
import { interText } from "@/utils/og/fonts.server";
import { formatRelativeTime } from "@/utils/og/relative_time";

import { OgContext } from "./context";

// ForecastAvailabilityChartOverflow: when the reveal date is, or that there
// are no forecasts yet, centered over the chart.
export function OgAvailabilityOverlay({
  availability,
  showEmpty = true,
  width,
  height,
  fontSize,
  lineHeight,
  maxWidth,
  paddingTop = 0,
  paddingRight = 0,
  ctx,
}: {
  availability: ForecastAvailability | undefined;
  showEmpty?: boolean;
  width: number;
  height: number;
  fontSize: number;
  lineHeight: number;
  maxWidth?: number;
  paddingTop?: number;
  paddingRight?: number;
  ctx: OgContext;
}) {
  const text = availability?.cpRevealsOn
    ? `${ctx.t("cpRevealed")} ${formatRelativeTime(
        new Date(availability.cpRevealsOn),
        { locale: ctx.locale }
      )}`
    : showEmpty && availability?.isEmpty
      ? ctx.t("noForecastsYet")
      : null;
  if (!text) return null;

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width,
        height,
        boxSizing: "border-box",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        paddingTop,
        paddingRight,
      }}
    >
      <div
        style={{
          display: "flex",
          maxWidth,
          textAlign: "center",
          ...interText(fontSize, 400, lineHeight),
          color: ctx.color("gray", 700),
        }}
      >
        {text}
      </div>
    </div>
  );
}
