import { unstable_cache } from "next/cache";
import { NextRequest, NextResponse } from "next/server";

import { isEmbedId } from "@/components/markdown_editor/createJsxComponent";
import { getTweet } from "@/utils/tweets.server";

const HOUR = 3600;
const DAY = 24 * HOUR;

const FULL_TWEET_CACHE = `public, max-age=${DAY}, stale-while-revalidate=${7 * DAY}`;
// Shorter, so full tweets return soon after react-tweet works again
const PREVIEW_CACHE = `public, max-age=${HOUR}`;

const getCachedTweet = unstable_cache(getTweet, ["tweet"], {
  revalidate: HOUR,
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const tweet = isEmbedId(id) ? await getCachedTweet(id) : null;
    if (!tweet) {
      return NextResponse.json({ data: null }, { status: 404 });
    }

    return NextResponse.json(tweet, {
      headers: {
        "Cache-Control": tweet.data ? FULL_TWEET_CACHE : PREVIEW_CACHE,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch tweet";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
