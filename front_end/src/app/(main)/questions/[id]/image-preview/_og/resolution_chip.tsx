import { QuestionStatus } from "@/types/post";
import { QuestionWithForecasts } from "@/types/question";
import { formatResolution } from "@/utils/formatters/resolution";
import { interFont, interText } from "@/utils/og/fonts.server";
import { isSuccessfullyResolved } from "@/utils/questions/resolution";

import { OgContext } from "./context";

export function isResolvedForHeader(question: QuestionWithForecasts) {
  return question.status === QuestionStatus.RESOLVED && !!question.resolution;
}

/** QuestionResolutionChip, size "md", as the embed header shows it. */
export function OgResolutionChip({
  question,
  ctx,
}: {
  question: QuestionWithForecasts;
  ctx: OgContext;
}) {
  const { color, t } = ctx;
  const formatted = formatResolution({
    resolution: question.resolution,
    questionType: question.type,
    scaling: question.scaling,
    locale: ctx.locale,
    unit: question.unit,
    actual_resolve_time: question.actual_resolve_time ?? null,
    completeBounds: true,
    longBounds: true,
  });
  const successful = isSuccessfullyResolved(question.resolution);
  const unit = question.unit;

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        flexShrink: 1,
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flexShrink: 1,
          minWidth: 0,
          alignItems: "center",
          borderRadius: 10,
          border: `1px solid ${
            successful ? color("purple", 500) : color("gray", 300)
          }`,
          padding: "10px 16px",
        }}
      >
        {successful && (
          <div
            style={{
              ...interText(12, 400, 16),
              textTransform: "uppercase",
              color: color("purple", 700),
            }}
          >
            {t("resolved")}
          </div>
        )}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            ...interText(18, 700, 28),
            textAlign: "center",
            color: successful ? color("purple", 800) : color("gray", 700),
          }}
        >
          <div style={{ flexShrink: 1, minWidth: 0 }}>
            {unit ? formatted.replace(unit, "") : formatted}
          </div>
          {successful && unit && <div style={interFont(18, 400)}>{unit}</div>}
        </div>
      </div>
    </div>
  );
}
