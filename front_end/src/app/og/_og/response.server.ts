import "server-only";

import { NextResponse } from "next/server";
import type { ReactElement } from "react";

import { logError } from "@/utils/core/errors";
import { ogImageResponse } from "@/utils/og/image_response.server";

// What the screenshot-based routes sent; the CDN keeps each image a day.
const OG_ROUTE_CACHE_CONTROL =
  "public, max-age=0, s-maxage=86400, stale-while-revalidate=3600";

/** The card as a PNG, or a JSON 500 if rendering fails. */
export async function ogRouteResponse(
  card: ReactElement,
  errorMessage: string,
  size?: { width: number; height: number }
): Promise<Response> {
  try {
    return await ogImageResponse(card, {
      ...size,
      cacheControl: OG_ROUTE_CACHE_CONTROL,
    });
  } catch (error) {
    logError(error);
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

/** JSON 502 for a failed data fetch. */
export function upstreamError(error: unknown, message: string): Response {
  logError(error);
  return NextResponse.json({ error: message }, { status: 502 });
}
