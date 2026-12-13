import "server-only";

import type { ReactNode } from "react";
import satori from "satori";

import { loadDynamicAsset } from "./dynamic_assets.server";
import { getOgFonts } from "./fonts.server";
import { OG_POINT_SCALE_FACTOR } from "./image_response.server";

// Card layouts that depend on text size, like the chart height under a
// question title, measure with the engine the image renders with first.

async function layout(element: ReactNode, width: number) {
  return satori(element, {
    width,
    pointScaleFactor: OG_POINT_SCALE_FACTOR,
    fonts: await getOgFonts(),
    loadAdditionalAsset: loadDynamicAsset,
  });
}

/** Height of `element` laid out in a `width`-wide column. */
export async function measureHeight(
  element: ReactNode,
  width: number
): Promise<number> {
  const svg = await layout(
    <div style={{ display: "flex", flexDirection: "column", width }}>
      {element}
    </div>,
    width
  );
  const match = svg.match(/^<svg[^>]*\sheight="([\d.]+)"/);
  return match ? Number(match[1]) : 0;
}

const MARKER_COLOR = "#fe01fe";

/**
 * Width `element` takes at its content size (honoring its own min/max
 * width), read from a marker background in the layout output.
 */
export async function measureWidth(
  element: ReactNode,
  maxWidth = 2000
): Promise<number> {
  const svg = await layout(
    <div style={{ display: "flex", alignItems: "flex-start", width: maxWidth }}>
      <div style={{ display: "flex", backgroundColor: MARKER_COLOR }}>
        {element}
      </div>
    </div>,
    maxWidth
  );
  const match = svg.match(
    new RegExp(`<rect[^>]*\\swidth="([\\d.]+)"[^>]*fill="${MARKER_COLOR}"`)
  );
  return match ? Number(match[1]) : 0;
}
