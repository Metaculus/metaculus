// Satori draws an <svg> as an image cropped to its box, and ignores
// `overflow: visible`. Out-of-range resolution markers poke past the chart
// edge (the site draws them in VictoryPortal's overflow-visible layer), so
// their SVG gets a canvas padded on every side, in the same coordinates.
const MARGIN = 24;

/** Props for an absolutely positioned svg whose content may spill out. */
export function overflowSvgProps({
  viewWidth,
  viewHeight,
  boxWidth = viewWidth,
  boxHeight = viewHeight,
}: {
  viewWidth: number;
  viewHeight: number;
  boxWidth?: number;
  boxHeight?: number;
}) {
  const scale = boxWidth / viewWidth;
  return {
    width: boxWidth + 2 * MARGIN * scale,
    height: boxHeight + 2 * MARGIN * scale,
    viewBox: `${-MARGIN} ${-MARGIN} ${viewWidth + 2 * MARGIN} ${viewHeight + 2 * MARGIN}`,
    style: {
      position: "absolute" as const,
      left: -MARGIN * scale,
      top: -MARGIN * scale,
    },
  };
}
