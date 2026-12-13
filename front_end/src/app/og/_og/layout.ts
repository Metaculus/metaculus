import type { CSSProperties } from "react";

/**
 * One line of text with a fractional CSS line height. Browsers keep it in
 * 1/64 px while satori rounds it to whole pixels; a box of the browser's
 * height with the line height floored puts the baseline where Chrome does.
 */
export function lineBox(
  fontSize: number,
  lineHeightRatio: number
): CSSProperties {
  const height = Math.floor(fontSize * lineHeightRatio * 64) / 64;
  return {
    display: "flex",
    height,
    lineHeight: `${Math.floor(height)}px`,
    whiteSpace: "nowrap",
  };
}

/**
 * Same color at zero alpha. Browsers interpolate gradients in premultiplied
 * space, so `transparent` stops don't darken; SVG gradients don't.
 */
export function transparentOf(rgba: string): string {
  return rgba.replace(
    /rgba?\(([^,]+),([^,]+),([^,)]+)(,[^)]*)?\)/,
    "rgba($1,$2,$3,0)"
  );
}
