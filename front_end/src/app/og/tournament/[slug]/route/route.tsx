import { NextRequest, NextResponse } from "next/server";

import ServerProjectsApi from "@/services/api/projects/projects.server";
import type { Tournament } from "@/types/projects";
import { logError } from "@/utils/core/errors";
import { stripHtmlTags } from "@/utils/formatters/string";
import { ogColors, parseOgTheme } from "@/utils/og/theme";

import { ogRouteResponse, upstreamError } from "../../../_og/response.server";
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  loadHeaderImage,
  renderTournamentBackdrop,
  TournamentBackdrop,
} from "../_og/backdrop.server";
import {
  CHIP_STRIP,
  measureTitleLines,
  OVERLAY_COLOR,
  TournamentCard,
} from "../_og/tournament_card";

const SLUG_PATTERN = /^[\w-]+$/;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  if (!SLUG_PATTERN.test(slug)) {
    return NextResponse.json({ error: "Invalid slug." }, { status: 400 });
  }
  const theme = parseOgTheme(req.nextUrl.searchParams.get("theme"), "light");

  let tournament: Tournament | null;
  try {
    // Revalidating makes the fetch anonymous, so private projects 404 and
    // never reach the CDN-cached image.
    // English like the old screenshot browser: one cached image per URL
    // is shared by every visitor.
    tournament = await ServerProjectsApi.getTournament(
      slug,
      { next: { revalidate: 3600 } },
      { forceLocale: "en" }
    );
  } catch (error) {
    if (!isNotFound(error)) {
      return upstreamError(error, "Failed to load the tournament.");
    }
    tournament = null;
  }
  if (!tournament) {
    return NextResponse.json(
      { error: "Tournament not found." },
      { status: 404 }
    );
  }

  let backdrop: TournamentBackdrop;
  let titleLines: number;
  try {
    [backdrop, titleLines] = await Promise.all([
      loadHeaderImage(tournament.header_image?.trim() || null).then((image) =>
        renderTournamentBackdrop(image, {
          background: ogColors(theme)("blue", 900),
          overlay: OVERLAY_COLOR,
          chip: CHIP_STRIP,
        })
      ),
      measureTitleLines(tournament.name),
    ]);
  } catch (error) {
    logError(error);
    return NextResponse.json(
      { error: "Failed to generate the tournament image." },
      { status: 500 }
    );
  }

  const description = stripHtmlTags(
    tournament.subtitle || tournament.description || ""
  )
    .split("\n")[0]
    ?.trim()
    .slice(0, 180);

  return ogRouteResponse(
    <TournamentCard
      title={tournament.name}
      titleLines={titleLines}
      description={description ?? ""}
      questionCount={tournament.questions_count ?? 0}
      backdrop={backdrop}
      theme={theme}
    />,
    "Failed to generate the tournament image.",
    { width: CARD_WIDTH, height: CARD_HEIGHT }
  );
}

// The API fetcher turns a 404 into Next's notFound(), which throws.
function isNotFound(error: unknown) {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return (
    typeof digest === "string" &&
    digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;404")
  );
}
