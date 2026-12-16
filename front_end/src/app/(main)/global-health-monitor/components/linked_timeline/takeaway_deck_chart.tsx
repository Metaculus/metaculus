"use client";

import { BasicQuestionContent } from "@/app/(main)/labor-hub/components/question_cards/basic_question";
import useMediaQuery from "@/hooks/use_media_query";
import { PostWithForecasts } from "@/types/post";

import { GHM_VALUES, GhmValueKey, ValueRef } from "../../config/questions";
import { useGhmSnapshot } from "../ghm_data_provider";

const CHART_HEIGHT = 150;

export function TakeawayDeckChart({
  post,
  valueKey,
}: {
  post: PostWithForecasts;
  valueKey: GhmValueKey;
}) {
  const ref: ValueRef = GHM_VALUES[valueKey];
  const snapshot = useGhmSnapshot();
  const subtitle = snapshot?.values[valueKey]?.subtitle;
  // The deck is hidden from md up, so only phones mount its charts. They appear after
  // hydration, into space held for them.
  const isPhone = useMediaQuery("(max-width: 767px)");

  return (
    <>
      <p className="mb-1 mt-3 text-xs text-blue-700 [text-wrap:pretty] dark:text-blue-700-dark">
        {post.short_title || post.title}
        {subtitle && ` · ${subtitle}`}
      </p>
      <div style={{ minHeight: CHART_HEIGHT }}>
        {isPhone && (
          // Not interactive, so a swipe across the chart still moves the deck.
          <BasicQuestionContent
            postData={post}
            preferTimeline
            subQuestionId={ref.subQuestionId}
            chartHeight={CHART_HEIGHT}
            nonInteractive
          />
        )}
      </div>
    </>
  );
}
