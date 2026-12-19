import type { CSSProperties, ReactNode } from "react";

import { textBaseline } from "./fonts.server";

const ANCHOR_BOX_WIDTH = 400;

type Props = {
  x: number;
  y: number;
  fontSize: number;
  anchor?: "start" | "middle" | "end";
  // SVG `rotate(angle, cx, cy)`, in the same coordinates as x/y.
  rotate?: { angle: number; cx: number; cy: number };
  style?: CSSProperties;
  children: ReactNode;
};

/**
 * Text placed like SVG `<text x y text-anchor>`: `y` is the baseline.
 * Satori can't size absolute boxes to their content for anchoring, so the
 * text sits in a fixed-width box aligned to the anchor.
 */
export function SvgText({
  x,
  y,
  fontSize,
  anchor = "start",
  rotate,
  style,
  children,
}: Props) {
  const left =
    anchor === "start"
      ? x
      : anchor === "middle"
        ? x - ANCHOR_BOX_WIDTH / 2
        : x - ANCHOR_BOX_WIDTH;
  const top = y - textBaseline(fontSize, fontSize);
  return (
    <div
      style={{
        position: "absolute",
        left,
        top,
        ...(rotate
          ? {
              transform: `rotate(${rotate.angle}deg)`,
              transformOrigin: `${rotate.cx - left}px ${rotate.cy - top}px`,
            }
          : {}),
        width: ANCHOR_BOX_WIDTH,
        display: "flex",
        justifyContent:
          anchor === "start"
            ? "flex-start"
            : anchor === "middle"
              ? "center"
              : "flex-end",
        fontSize,
        lineHeight: `${fontSize}px`,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

// Arial Bold advance widths (em) for ASCII 32–126. Value chips size their
// background from getBBox() before the webfont loads, so browsers measure
// their weight-650 text with the bold system sans-serif (Arial metrics).
const ARIAL_BOLD_ASCII_WIDTHS = [
  0.2778, 0.333, 0.4741, 0.5562, 0.5562, 0.8892, 0.7222, 0.2378, 0.333, 0.333,
  0.3892, 0.584, 0.2778, 0.333, 0.2778, 0.2778, 0.5562, 0.5562, 0.5562, 0.5562,
  0.5562, 0.5562, 0.5562, 0.5562, 0.5562, 0.5562, 0.333, 0.333, 0.584, 0.584,
  0.584, 0.6108, 0.9751, 0.7222, 0.7222, 0.7222, 0.7222, 0.667, 0.6108, 0.7778,
  0.7222, 0.2778, 0.5562, 0.7222, 0.6108, 0.833, 0.7222, 0.7778, 0.667, 0.7778,
  0.7222, 0.667, 0.6108, 0.7222, 0.667, 0.9438, 0.667, 0.667, 0.6108, 0.333,
  0.2778, 0.333, 0.584, 0.5562, 0.333, 0.5562, 0.6108, 0.5562, 0.6108, 0.5562,
  0.333, 0.6108, 0.6108, 0.2778, 0.2778, 0.5562, 0.2778, 0.8892, 0.6108, 0.6108,
  0.6108, 0.6108, 0.3892, 0.5562, 0.333, 0.6108, 0.5562, 0.7778, 0.5562, 0.5562,
  0.5, 0.3892, 0.2798, 0.3892, 0.584,
];

export function fallbackBoldTextWidth(
  text: string,
  fontSize: number,
  letterSpacingEm = 0
): number {
  let em = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    em += ARIAL_BOLD_ASCII_WIDTHS[code - 32] ?? 0.5562;
    em += letterSpacingEm;
  }
  return em * fontSize;
}
