import type { CSSProperties } from "react";

import { interFont, interText } from "@/utils/og/fonts.server";
import { measureHeight } from "@/utils/og/measure.server";
import { OgTheme, ogColors, withAlpha } from "@/utils/og/theme";

import {
  CARD_HEIGHT,
  CARD_WIDTH,
  ChipStrip,
  TournamentBackdrop,
} from "./backdrop.server";

const PADDING = 48;
const CHIP_HEIGHT = 55;

/** Where the question count chip sits; its backdrop is blurred ahead of time. */
export const CHIP_STRIP: ChipStrip = {
  top: CARD_HEIGHT - PADDING - CHIP_HEIGHT,
  height: CHIP_HEIGHT,
  width: CARD_WIDTH - PADDING,
};

const light = ogColors("light");
const WHITE = light("gray", 0);
export const OVERLAY_COLOR = light("blue", 900);

const textShadow = (y: number, blur: number) =>
  `drop-shadow(0 ${y}px ${blur}px rgba(0,0,0,0.35))`;

// 64px at `leading-[1.05]`, clamped to two lines. Chrome keeps the line
// height in 1/64 px; satori rounds it, so the box gets Chrome's height.
const TITLE_LINE_HEIGHT = Math.floor(64 * 1.05 * 64) / 64;
const titleStyle: CSSProperties = {
  display: "block",
  width: CARD_WIDTH - 2 * PADDING,
  ...interFont(64, 800),
  lineHeight: `${Math.floor(TITLE_LINE_HEIGHT)}px`,
  lineClamp: 2,
};

/** How many lines (one or two) the title wraps to. */
export async function measureTitleLines(title: string): Promise<number> {
  const height = await measureHeight(
    <div style={titleStyle}>{title}</div>,
    CARD_WIDTH - 2 * PADDING
  );
  return Math.min(
    2,
    Math.max(1, Math.round(height / Math.floor(TITLE_LINE_HEIGHT)))
  );
}

type Props = {
  title: string;
  titleLines: number;
  description: string;
  questionCount: number;
  backdrop: TournamentBackdrop;
  theme: OgTheme;
};

/**
 * Header image under a darkening gradient, with the brand, title, first line
 * of the description and question count along the bottom.
 */
export function TournamentCard({
  title,
  titleLines,
  description,
  questionCount,
  backdrop,
  theme,
}: Props) {
  // Dark mode's global `h1` color wins over the page's `text-gray-0`.
  const titleColor = theme === "dark" ? ogColors("dark")("gray", 800) : WHITE;

  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        overflow: "hidden",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
      <img
        src={backdrop.image}
        width={CARD_WIDTH}
        height={CARD_HEIGHT}
        style={{ position: "absolute", top: 0, left: 0 }}
      />
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: CARD_WIDTH,
          height: CARD_HEIGHT,
          boxSizing: "border-box",
          padding: PADDING,
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginBottom: 12,
            color: WHITE,
            filter: textShadow(1, 4),
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 32,
              height: 32,
              borderRadius: 6,
              backgroundColor: light("blue", 800),
              ...interText(20, 400, 20),
            }}
          >
            M
          </div>
          <div style={{ display: "flex", ...interText(28, 600, 28) }}>
            Metaculus
          </div>
        </div>
        <div
          style={{
            ...titleStyle,
            height: titleLines * TITLE_LINE_HEIGHT,
            color: titleColor,
            filter: textShadow(2, 8),
          }}
        >
          {title}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            gap: 24,
            marginTop: 24,
          }}
        >
          <div
            style={{
              display: "flex",
              flexGrow: 1,
              flexBasis: 0,
              minWidth: 0,
              ...interText(28, 500, 42),
              color: withAlpha(WHITE, 0.9),
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              filter: textShadow(1, 4),
            }}
          >
            {description}
          </div>
          {questionCount > 0 ? (
            <QuestionCountChip count={questionCount} backdrop={backdrop.chip} />
          ) : (
            <div style={{ display: "flex" }} />
          )}
        </div>
      </div>
    </div>
  );
}

function QuestionCountChip({
  count,
  backdrop,
}: {
  count: number;
  backdrop: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        flexShrink: 0,
        height: CHIP_HEIGHT,
        boxSizing: "border-box",
        padding: "8px 16px",
        borderRadius: 12,
        overflow: "hidden",
        boxShadow:
          "0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -2px rgba(0,0,0,0.1)",
      }}
    >
      {/* `backdrop-filter: blur(4px)`: the strip behind the chip, pre-blurred
          and pinned to the card's bottom right like the chip itself. */}
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
      <img
        src={backdrop}
        width={CHIP_STRIP.width}
        height={CHIP_STRIP.height}
        style={{ position: "absolute", right: 0, bottom: 0 }}
      />
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: withAlpha(OVERLAY_COLOR, 0.6),
        }}
      />
      <div
        style={{
          display: "flex",
          position: "relative",
          ...interText(26, 700, 39),
          color: WHITE,
        }}
      >
        {`${count} ${count === 1 ? "Question" : "Questions"}`}
      </div>
    </div>
  );
}
