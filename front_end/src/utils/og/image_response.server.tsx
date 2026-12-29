import "server-only";
import { renderAsync } from "@resvg/resvg-js";
import type { ReactElement } from "react";
import satori from "satori";

import { loadDynamicAsset } from "./dynamic_assets.server";
import { getOgFonts } from "./fonts.server";

export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

type OgRenderOptions = {
  width?: number;
  height?: number;
};

// Layout rounding grid. Browsers lay out in 1/64 px, and cards scaled up with
// a CSS transform would magnify whole-pixel rounding.
export const OG_POINT_SCALE_FACTOR = 64;

// Nothing purges these images when a question is deleted or made private, so
// this is how long one can stay up afterwards.
export const OG_CACHE_CONTROL = "public, max-age=0, s-maxage=900";

/**
 * Satori + resvg, the pipeline behind next/og, used directly: next/og
 * rasterizes with sharp whenever it is installed (it is, for next/image), and
 * sharp's librsvg mis-renders the nested SVG images satori emits for charts
 * and icons. Its bundled satori (0.29) also lays text out without kerning
 * while drawing it kerned, which moves line breaks.
 */
export async function renderOgPng(
  element: ReactElement,
  { width = OG_IMAGE_WIDTH, height = OG_IMAGE_HEIGHT }: OgRenderOptions = {}
): Promise<Buffer> {
  const svg = await satori(element, {
    width,
    height,
    pointScaleFactor: OG_POINT_SCALE_FACTOR,
    fonts: await getOgFonts(),
    loadAdditionalAsset: loadDynamicAsset,
  });
  // Rasterizes on the libuv thread pool: the sync Resvg.render() blocks every
  // other request on this server for ~65ms per card.
  const image = await renderAsync(svg, {
    fitTo: { mode: "width", value: width },
  });
  return image.asPng();
}

/** Renders before responding, so a failure is a catchable error. */
export async function ogImageResponse(
  element: ReactElement,
  {
    cacheControl = OG_CACHE_CONTROL,
    ...renderOptions
  }: OgRenderOptions & { cacheControl?: string } = {}
): Promise<Response> {
  const png = await renderOgPng(element, renderOptions);
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control":
        process.env.NODE_ENV === "production" ? cacheControl : "no-store",
    },
  });
}
