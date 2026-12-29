import { faArrowDown, faArrowUp } from "@fortawesome/free-solid-svg-icons";
import { isNil } from "lodash";

import {
  getMovementComponents,
  getMovementPeriodMessage,
} from "@/components/cp_movement";
import { QuestionStatus } from "@/types/post";
import {
  MovementDirection,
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

function getOgMovement(question: QuestionWithForecasts, ctx: OgContext) {
  const cpMovement =
    question.aggregations[question.default_aggregation_method]?.movement;
  if (!cpMovement || !cpMovement.divergence || cpMovement.divergence < 0.01) {
    return null;
  }
  const components = getMovementComponents(
    question,
    cpMovement,
    ctx.t as unknown as Parameters<typeof getMovementComponents>[2]
  );
  if (!components) return null;

  const isUp = cpMovement.direction === MovementDirection.UP;
  const isDown = cpMovement.direction === MovementDirection.DOWN;
  const textColor = isUp
    ? ctx.color("olive", 700)
    : isDown
      ? ctx.color("salmon", 600)
      : ctx.color("gray", 500);
  // The period message around the value, e.g. ["", " this week"].
  const [before = "", after = ""] = ctx.t
    .markup(getMovementPeriodMessage(Number(cpMovement.period)), {
      value: () => "\u0000",
    })
    .split("\u0000");
  return { cpMovement, components, isUp, isDown, textColor, before, after };
}

// satori trims the spaces between the value and the words
const keepEdgeSpaces = (text: string) => text.replace(/^ | $/g, "\u00a0");

/** max-w-32 on the binary header's movement line. */
export const MOVEMENT_CHIP_MAX_WIDTH = 128;

/**
 * QuestionCPMovement as a chip and message ("↑ 11.2% this week") in the
 * binary header. The line is as wide as its content (pass `width` up to
 * MOVEMENT_CHIP_MAX_WIDTH), and the message is cut with an ellipsis.
 */
export function OgCPMovementChip({
  question,
  unit,
  width,
  ctx,
}: {
  question: QuestionWithForecasts;
  unit?: string;
  width?: number;
  ctx: OgContext;
}) {
  const movement = getOgMovement(question, ctx);
  if (!movement) return null;
  const { components, isUp, isDown, textColor, before, after } = movement;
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
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        alignSelf: "center",
        width,
        height: 24,
        color: textColor,
      }}
    >
      {/* The inline chip's top padding is clipped by the truncating line. */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          flexShrink: 0,
          padding: "1px 6px 2px",
          borderRadius: 2,
          backgroundColor: background,
        }}
      >
        {(isUp || isDown) && (
          <div style={{ display: "flex", marginTop: 1.75, marginRight: 4 }}>
            <FaIcon
              icon={isUp ? faArrowUp : faArrowDown}
              size={14}
              color={textColor}
            />
          </div>
        )}
        <div
          style={{
            ...interText(14, 700, 17, { tabularNums: true }),
            whiteSpace: "nowrap",
          }}
        >
          {value}
        </div>
      </div>
      <div
        style={{
          ...interText(14, 500, 20),
          minWidth: 0,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {keepEdgeSpaces(before + after)}
      </div>
    </div>
  );
}

/**
 * QuestionCPMovement as a message ("↑ 284 this week"), as the embed shows it
 * under the continuous CP box's chart: one line, no unit.
 */
export function OgCPMovementMessage({
  question,
  ctx,
}: {
  question: QuestionWithForecasts;
  ctx: OgContext;
}) {
  const movement = getOgMovement(question, ctx);
  if (!movement) return null;
  const { cpMovement, components, isUp, isDown, textColor, before, after } =
    movement;
  const textIcon =
    cpMovement.direction === MovementDirection.EXPANDED
      ? "←→"
      : cpMovement.direction === MovementDirection.CONTRACTED
        ? "→←"
        : null;
  const text = { ...interText(14, 500, 20), whiteSpace: "nowrap" } as const;

  // The text-bottom aligned 10px arrows make the line box 2px taller.
  const textTop = textIcon ? 2 : 0;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        alignSelf: "center",
        minWidth: 100,
        maxWidth: "100%",
        height: 20 + textTop,
        overflow: "hidden",
        color: textColor,
      }}
    >
      {(isUp || isDown) && (
        <div style={{ display: "flex", marginTop: 2.75, marginRight: 4 }}>
          <FaIcon
            icon={isUp ? faArrowUp : faArrowDown}
            size={14}
            color={textColor}
          />
        </div>
      )}
      {textIcon && (
        <div
          style={{ ...interText(10, 500, 12), marginTop: 4, marginRight: 4 }}
        >
          {textIcon}
        </div>
      )}
      {before && (
        <div style={{ ...text, marginTop: textTop }}>
          {keepEdgeSpaces(before)}
        </div>
      )}
      <div
        style={{
          ...interText(14, 700, 20, { tabularNums: true }),
          whiteSpace: "nowrap",
          marginTop: textTop,
        }}
      >
        {components.amount.toString()}
      </div>
      {after && (
        <div style={{ ...text, marginTop: textTop }}>
          {keepEdgeSpaces(after)}
        </div>
      )}
    </div>
  );
}
