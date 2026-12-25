"use client";

import React, { useEffect, useRef, useState } from "react";

import { ContinuousQuestionTypes } from "@/constants/questions";
import { EmbedChartType, TimelineChartZoomOption } from "@/types/charts";
import { PostWithForecasts } from "@/types/post";
import { QuestionType } from "@/types/question";
import cn from "@/utils/core/cn";
import { isConditionalPost } from "@/utils/questions/helpers";

import EmbedQuestionCard from "./embed_question_card";
import { EmbedTheme } from "../constants/embed_theme";
import { getSizeForPost, MIN_EMBED_WIDTH } from "../helpers/embed_size";

type Props = {
  post: PostWithForecasts;
  theme?: EmbedTheme;
  titleOverride?: string;
  customWidth?: number;
  customHeight?: number;
  defaultZoom?: TimelineChartZoomOption;
  embedChartType?: EmbedChartType;
};

const DYNAMIC_BELOW_WIDTH = 440;

const EmbedScreen: React.FC<Props> = ({
  post,
  theme,
  titleOverride,
  customWidth,
  customHeight,
  defaultZoom,
  embedChartType,
}) => {
  const frameRef = useRef<HTMLDivElement | null>(null);

  const [containerWidth, setContainerWidth] = useState(MIN_EMBED_WIDTH);

  useEffect(() => {
    if (!frameRef.current) return;

    const el = frameRef.current;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      const rawWidth = entry?.contentRect.width ?? MIN_EMBED_WIDTH;
      setContainerWidth(Math.round(rawWidth));
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, [post]);

  // Check if custom dimensions are provided
  const hasCustomDimensions =
    typeof customWidth === "number" && typeof customHeight === "number";

  // Disable dynamic mode when custom dimensions are set
  const isDynamic =
    !hasCustomDimensions && containerWidth < DYNAMIC_BELOW_WIDTH;

  const effectiveWidthForSizing = isDynamic
    ? containerWidth
    : Math.max(containerWidth, MIN_EMBED_WIDTH);

  // Use custom dimensions if both are provided, otherwise use default sizing logic
  const snapped = hasCustomDimensions
    ? { width: customWidth, height: customHeight }
    : getSizeForPost(post, effectiveWidthForSizing);

  const baseWidth = hasCustomDimensions
    ? customWidth
    : isDynamic
      ? effectiveWidthForSizing
      : snapped.width || MIN_EMBED_WIDTH;

  const baseHeight = hasCustomDimensions
    ? customHeight
    : snapped.height || MIN_EMBED_WIDTH;

  const isBinary = post.question?.type === QuestionType.Binary;
  const isContinuous =
    post.question &&
    ContinuousQuestionTypes.some((t) => t === post.question?.type);

  const frameStyle: React.CSSProperties = {
    width: isDynamic ? "100%" : baseWidth,
    ...(isDynamic ? {} : { minWidth: MIN_EMBED_WIDTH }),
    ...(isDynamic ? {} : { height: baseHeight, minHeight: baseHeight }),

    boxSizing: "border-box",
  };

  const hasContainerBackground = !!theme?.container?.backgroundColor;
  const hasCardBackground = !!theme?.card?.backgroundColor;

  return (
    <div
      ref={frameRef}
      className={cn(
        "flex size-full min-h-[inherit] items-center justify-center [container-type:inline-size]",
        !hasContainerBackground && "bg-blue-100 dark:bg-blue-100-dark"
      )}
      style={{
        minWidth: isDynamic ? undefined : MIN_EMBED_WIDTH,
        ...theme?.container,
      }}
    >
      <div
        className={cn(
          "text-gray-900 dark:text-gray-900-dark",
          !hasCardBackground && "bg-blue-100 dark:bg-blue-100-dark"
        )}
        style={{
          ...frameStyle,
          ...theme?.card,
        }}
      >
        <div
          className={cn(
            "EmbedQuestionCard flex flex-col p-5 pb-4",
            isConditionalPost(post) && "justify-between",
            isBinary || isContinuous ? "gap-5" : "gap-4 pb-5"
          )}
          style={{
            width: isDynamic ? "100%" : baseWidth,
            ...(isDynamic ? {} : { minWidth: MIN_EMBED_WIDTH }),
            ...(isDynamic
              ? { minHeight: 270, justifyContent: "space-between" }
              : { height: baseHeight, minHeight: baseHeight }),
            boxSizing: "border-box",
          }}
        >
          <EmbedQuestionCard
            size={snapped}
            post={post}
            theme={theme}
            titleOverride={titleOverride}
            containerWidth={containerWidth}
            defaultZoom={defaultZoom}
            embedChartType={embedChartType}
          />
        </div>
      </div>
    </div>
  );
};

export default EmbedScreen;
