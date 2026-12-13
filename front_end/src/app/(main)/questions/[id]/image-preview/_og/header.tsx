import { faArrowDown, faArrowUp } from "@fortawesome/free-solid-svg-icons";
import { isNil } from "lodash";

import { getMovementComponents } from "@/components/cp_movement";
import { QuestionStatus } from "@/types/post";
import {
  MovementDirection,
  QuestionType,
  QuestionWithForecasts,
  QuestionWithNumericForecasts,
} from "@/types/question";
import { describeArc } from "@/utils/charts/arc";
import { getBinaryGaugeColors } from "@/utils/colors/binary_gauge_colors";
import { interText } from "@/utils/og/fonts.server";
import { formatValueUnit } from "@/utils/questions/units";

import { OgContext } from "./context";
import { FaIcon } from "./icons";

export const TITLE_FONT_SIZE = 20;
export const TITLE_LINE_HEIGHT = 25;

export function OgTitle({
  title,
  maxLines,
  minHeight,
  ctx,
}: {
  title: string;
  maxLines: number;
  minHeight?: number;
  ctx: OgContext;
}) {
  return (
    <div style={{ display: "flex", width: "100%", flexShrink: 1, minWidth: 0 }}>
      <div
        style={{
          display: "block",
          width: "100%",
          ...interText(TITLE_FONT_SIZE, 700, TITLE_LINE_HEIGHT),
          color: ctx.color("blue", 800),
          minHeight,
          ...(maxLines > 0 ? { lineClamp: maxLines } : {}),
        }}
      >
        {allowHyphenBreaks(title)}
      </div>
    </div>
  );
}

// Browsers break after a hyphen even before digits ("2025-26"); satori follows
// Unicode line breaking, which doesn't. A zero-width space restores the break.
function allowHyphenBreaks(text: string) {
  return text.replace(/-(?=\d)/g, "-\u200b");
}

// BinaryCPBar in embed mode.
const GAUGE_WIDTH = 85;
const GAUGE_HEIGHT = 50;
const GAUGE_STROKE = 8;
const GAUGE_CURSOR_STROKE = 12;
const GAUGE_TICK_HALF = 2;
const GAUGE_ARC_ANGLE = Math.PI * 1.1;

export function OgBinaryGauge({
  question,
  ctx,
}: {
  question: QuestionWithNumericForecasts;
  ctx: OgContext;
}) {
  const cp =
    question.aggregations[question.default_aggregation_method]?.latest
      ?.centers?.[0];
  const isClosed = question.status === QuestionStatus.CLOSED;
  const cpPercentage = !isNil(cp) ? Math.round(cp * 1000) / 10 : null;
  const isInactive = isClosed || isNil(cp);
  const { hex } = getBinaryGaugeColors(cpPercentage ?? 0, isInactive);
  // The inactive palette paints text and arc through gray-600 classes,
  // which override the `#777777` attribute.
  const themed = isInactive ? ctx.color("gray", 600) : hex;

  const radius = (GAUGE_WIDTH - GAUGE_STROKE) / 2;
  const center = { x: GAUGE_WIDTH / 2, y: GAUGE_HEIGHT - GAUGE_STROKE };
  const background = describeArc({
    percentage: 100,
    arcAngle: GAUGE_ARC_ANGLE,
    center,
    radius,
  });
  const progress =
    cpPercentage && cpPercentage > 0
      ? describeArc({
          percentage: cpPercentage,
          arcAngle: GAUGE_ARC_ANGLE,
          center,
          radius,
        })
      : null;

  const startAngle = Math.PI - (GAUGE_ARC_ANGLE - Math.PI) / 2;
  const endAngle = startAngle + ((cpPercentage ?? 0) / 100) * GAUGE_ARC_ANGLE;
  const gradient = {
    x1: center.x + radius * Math.cos(startAngle),
    y1: center.y + radius * Math.sin(startAngle),
    x2: center.x + radius * Math.cos(endAngle),
    y2: center.y + radius * Math.sin(endAngle),
  };
  const tickAngle = (progress?.angle ?? 0) + Math.PI / 2;

  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        width: GAUGE_WIDTH,
        height: GAUGE_HEIGHT,
      }}
    >
      <svg
        width={GAUGE_WIDTH}
        height={GAUGE_HEIGHT}
        viewBox={`0 0 ${GAUGE_WIDTH} ${GAUGE_HEIGHT}`}
      >
        <defs>
          <linearGradient
            id="gauge"
            gradientUnits="userSpaceOnUse"
            {...gradient}
          >
            <stop offset="0%" stopColor={hex} stopOpacity="0" />
            <stop
              offset={`${Math.min(100, ((cpPercentage ?? 0) / 15) * 100)}%`}
              stopColor={hex}
              stopOpacity="1"
            />
          </linearGradient>
        </defs>
        <path
          d={background.path}
          fill="none"
          stroke={themed}
          strokeOpacity={0.15}
          strokeWidth={GAUGE_STROKE}
        />
        {progress && (
          <path
            d={progress.path}
            fill="none"
            stroke="url(#gauge)"
            strokeWidth={GAUGE_STROKE}
          />
        )}
        {progress && (
          <line
            x1={progress.endPoint.x - GAUGE_TICK_HALF * Math.cos(tickAngle)}
            y1={progress.endPoint.y - GAUGE_TICK_HALF * Math.sin(tickAngle)}
            x2={progress.endPoint.x + GAUGE_TICK_HALF * Math.cos(tickAngle)}
            y2={progress.endPoint.y + GAUGE_TICK_HALF * Math.sin(tickAngle)}
            stroke={themed}
            strokeWidth={GAUGE_CURSOR_STROKE}
          />
        )}
      </svg>
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: (GAUGE_WIDTH - 60) / 2,
          width: 60,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          color: themed,
        }}
      >
        <div style={interText(18, 700, 24)}>
          {cpPercentage != null ? `${cpPercentage}%` : "%"}
        </div>
        <div style={{ ...interText(9, 400, 9), textTransform: "uppercase" }}>
          {ctx.t("chance")}
        </div>
      </div>
    </div>
  );
}

/** QuestionCPMovement as a chip (binary header) or message. */
export function OgCPMovementChip({
  question,
  unit,
  ctx,
}: {
  question: QuestionWithForecasts;
  unit?: string;
  ctx: OgContext;
}) {
  const movement =
    question.aggregations[question.default_aggregation_method]?.movement;
  if (!movement || !movement.divergence || movement.divergence < 0.01) {
    return null;
  }
  const components = getMovementComponents(
    question,
    movement,
    ctx.t as unknown as Parameters<typeof getMovementComponents>[2]
  );
  if (!components) return null;

  const isUp = movement.direction === MovementDirection.UP;
  const isDown = movement.direction === MovementDirection.DOWN;
  const textColor = isUp
    ? ctx.color("olive", 700)
    : isDown
      ? ctx.color("salmon", 600)
      : ctx.color("gray", 500);
  const background = isUp
    ? ctx.color("olive", 300)
    : isDown
      ? ctx.color("salmon", 200)
      : ctx.color("gray", 200);
  const value = formatValueUnit(
    components.amount.toString(),
    unit ?? components.unit
  );

  return (
    <div style={{ display: "flex", justifyContent: "center" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          ...interText(14, 500, 16),
          color: textColor,
          backgroundColor: background,
          borderRadius: 2,
          padding: "2px 6px",
        }}
      >
        {(isUp || isDown) && (
          <div style={{ display: "flex", marginRight: 4 }}>
            <FaIcon
              icon={isUp ? faArrowUp : faArrowDown}
              size={14}
              color={textColor}
            />
          </div>
        )}
        <div style={interText(14, 700, 16, { tabularNums: true })}>{value}</div>
      </div>
    </div>
  );
}

export function isBinaryQuestion(
  question: QuestionWithForecasts
): question is QuestionWithNumericForecasts {
  return question.type === QuestionType.Binary;
}
