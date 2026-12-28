import { JsxComponentDescriptor } from "@mdxeditor/editor";
import { useQuery } from "@tanstack/react-query";
import { FC } from "react";
import { EmbeddedTweet, TweetNotFound, TweetSkeleton } from "react-tweet";

import { TweetResponse } from "@/types/tweet";

import TweetPreviewCard from "./tweet_preview_card";
import createEmbedEditorComponent, { isEmbedId } from "../createJsxComponent";

export const EMBEDDED_TWITTER_COMPONENT_NAME = "Tweet";

const HOUR_MS = 60 * 60 * 1000;

async function fetchTweet(id: string): Promise<TweetResponse> {
  const response = await fetch(`/tweet/${id}/?v=2`);
  if (response.status === 404) return { data: null };
  if (!response.ok) throw new Error(`Failed to fetch tweet ${id}`);
  return response.json();
}

const TweetContent: FC<{ id: string }> = ({ id }) => {
  const { data: tweet, isPending } = useQuery({
    queryKey: ["tweet", id],
    queryFn: () => fetchTweet(id),
    // Previews expire like the server's cache, so open tabs get full tweets back
    staleTime: ({ state }) => (state.data?.data ? Infinity : HOUR_MS),
    retry: false,
  });

  if (isPending) return <TweetSkeleton />;
  if (tweet?.data) return <EmbeddedTweet tweet={tweet.data} />;
  if (tweet && !tweet.preview) return <TweetNotFound />;
  return <TweetPreviewCard id={id} preview={tweet?.preview} />;
};

export const TweetEmbed: FC<{ id: string }> = ({ id }) => {
  if (!isEmbedId(id)) return null;

  return (
    <div className="tweet-embed" data-embed="tweet">
      <div className="tweet-embed-scroll">
        <TweetContent id={id} />
      </div>
    </div>
  );
};

export const tweetDescriptor: JsxComponentDescriptor = {
  name: EMBEDDED_TWITTER_COMPONENT_NAME,
  props: [{ name: "id", type: "string", required: true }],
  kind: "text",
  hasChildren: false,
  Editor: createEmbedEditorComponent(TweetEmbed),
};
