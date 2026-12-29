import { NextRequest, NextResponse } from "next/server";

import ServerPostsApi from "@/services/api/posts/posts.server";
import { logError } from "@/utils/core/errors";
import { ogImageResponse } from "@/utils/og/image_response.server";
import { parseOgTheme } from "@/utils/og/theme";

import { OG_LOCALE } from "./_og/context";
import { renderQuestionOgCard } from "./_og/question_card";

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const { id } = await props.params;

  const post = await ServerPostsApi.getPostAnonymous(Number(id), undefined, {
    forceLocale: OG_LOCALE,
  });
  if (!post) {
    return NextResponse.json({ error: "Question not found" }, { status: 404 });
  }

  const theme = parseOgTheme(request.nextUrl.searchParams.get("theme"), "dark");

  try {
    return await ogImageResponse(await renderQuestionOgCard(post, theme));
  } catch (error) {
    logError(error);
    return NextResponse.json(
      { error: "Failed to generate a question image." },
      { status: 500 }
    );
  }
}
