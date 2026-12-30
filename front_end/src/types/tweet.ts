import type { Tweet } from "react-tweet/api";

export type TweetPreviewSegment = { text: string; href?: string };

export type TweetPreview = {
  authorName: string;
  authorHandle: string;
  segments: TweetPreviewSegment[];
  createdAt: string | null;
};

export type TweetResponse = {
  data: Tweet | null;
  preview?: TweetPreview;
};
