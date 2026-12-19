import { chartFont } from "@/utils/og/fonts.server";
import { SvgText } from "@/utils/og/svg_text";

const FONT_SIZE = 10;
// VictoryLabel's baseline offset for its default verticalAnchor at 10px.
const BASELINE_OFFSET = 8.55;

/**
 * The y axis unit label Victory draws for a right-hand axis: centered on
 * (x, y) and rotated to read bottom to top.
 */
export function UnitAxisLabel({
  x,
  y,
  text,
  color,
}: {
  x: number;
  y: number;
  text: string;
  color: string;
}) {
  return (
    <SvgText
      x={x}
      y={y + BASELINE_OFFSET}
      fontSize={FONT_SIZE}
      anchor="middle"
      rotate={{ angle: -90, cx: x, cy: y }}
      style={{ ...chartFont(FONT_SIZE), color }}
    >
      {text}
    </SvgText>
  );
}
