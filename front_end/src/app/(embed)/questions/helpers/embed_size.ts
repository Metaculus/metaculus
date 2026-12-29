import { ContinuousQuestionTypes } from "@/constants/questions";
import { GroupOfQuestionsGraphType, PostWithForecasts } from "@/types/post";
import { QuestionType } from "@/types/question";
import { isGroupOfQuestionsPost } from "@/utils/questions/helpers";

import { EmbedSize } from "./embed_chart_height";

export const MIN_EMBED_WIDTH = 360;
export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

function getBinaryContinuousSize(containerWidth: number): EmbedSize {
  if (containerWidth >= 550) return { width: 550, height: 360 };
  if (containerWidth >= 440) return { width: 440, height: 360 };
  return { width: 360, height: 360 };
}

function getOtherSize(containerWidth: number): EmbedSize {
  if (containerWidth >= 550) return { width: 550, height: 270 };
  if (containerWidth >= 440) return { width: 440, height: 270 };
  if (containerWidth >= 400) return { width: 400, height: 360 };
  return { width: 360, height: 360 };
}

/** Binary, continuous and fan-chart cards fill the OG image by height. */
export function isTallEmbedPost(post: PostWithForecasts): boolean {
  const isBinaryOrContinuous =
    !!post.question &&
    (post.question.type === QuestionType.Binary ||
      ContinuousQuestionTypes.some((t) => t === post.question?.type));

  const isFanChart =
    isGroupOfQuestionsPost(post) &&
    post.group_of_questions?.graph_type === GroupOfQuestionsGraphType.FanGraph;

  return isBinaryOrContinuous || isFanChart;
}

export function getSizeForPost(
  post: PostWithForecasts,
  containerWidth: number
): EmbedSize {
  return isTallEmbedPost(post)
    ? getBinaryContinuousSize(containerWidth)
    : getOtherSize(containerWidth);
}

/**
 * The OG image lays the card out at its embed size, then scales it up to
 * cover the image: by height for tall cards, by width otherwise.
 */
export function getOgEmbedLayout(
  post: PostWithForecasts,
  viewport: EmbedSize = { width: OG_WIDTH, height: OG_HEIGHT }
) {
  const snapped = getSizeForPost(post, OG_WIDTH);
  const baseWidth = snapped.width || MIN_EMBED_WIDTH;
  const baseHeight = snapped.height || MIN_EMBED_WIDTH;
  const scaleByHeight = isTallEmbedPost(post);
  const scale = scaleByHeight
    ? viewport.height / baseHeight
    : viewport.width / baseWidth;
  const contentWidth = scaleByHeight
    ? Math.max(baseWidth, viewport.width / scale)
    : baseWidth;

  return {
    scale,
    baseHeight,
    contentWidth,
    size: { ...snapped, width: contentWidth },
  };
}
