"use client";

import { useState } from "react";

import GroupTimeline from "@/app/(main)/questions/[id]/components/group_timeline";
import BinaryQuestionPrediction from "@/app/(main)/questions/[id]/components/question_view/consumer_question_view/prediction/single_question_prediction/binary_question_prediction";
import ContinuousQuestionPrediction from "@/app/(main)/questions/[id]/components/question_view/consumer_question_view/prediction/single_question_prediction/continuous_question_prediction";
import NumericTimeline from "@/components/charts/numeric_timeline";
import { GroupTimelineMarker } from "@/components/charts/primitives/timeline_markers/types";
import DateForecastCard from "@/components/consumer_post_card/group_forecast_card/date_forecast_card";
import NumericForecastCard from "@/components/consumer_post_card/group_forecast_card/numeric_forecast_card";
import PercentageForecastCard from "@/components/consumer_post_card/group_forecast_card/percentage_forecast_card";
import TimeSeriesChart from "@/components/consumer_post_card/time_series_chart";
import DetailedMultipleChoiceChartCard from "@/components/detailed_question_card/detailed_question_card/multiple_choice_chart_card";
import { usePrintOverride } from "@/contexts/theme_override_context";
import {
  TimelineChartZoomOption,
  TimelineYDomainOptions,
} from "@/types/charts";
import { GroupOfQuestionsGraphType, PostWithForecasts } from "@/types/post";
import { QuestionType } from "@/types/question";
import {
  getGroupForecastAvailability,
  getQuestionForecastAvailability,
} from "@/utils/questions/forecastAvailability";
import { sortGroupPredictionOptions } from "@/utils/questions/groupOrdering";
import {
  isGroupOfQuestionsPost,
  isMultipleChoicePost,
  isQuestionPost,
  getPostDrivenTime,
} from "@/utils/questions/helpers";

import { useLaborHubChartHover } from "../labor_hub_chart_hover_context";

export function BasicQuestionContent({
  postData,
  preferTimeline,
  chartHeight,
  subQuestionId,
  timelineMarkers,
  timelineSubtitle,
  yDomainOptions,
  asOfTime,
  nonInteractive = false,
}: {
  postData: PostWithForecasts;
  preferTimeline?: boolean;
  chartHeight?: number;
  subQuestionId?: number;
  timelineMarkers?: GroupTimelineMarker[];
  timelineSubtitle?: string;
  yDomainOptions?: TimelineYDomainOptions;
  /** Ends group timelines at this time (ms), for pages that show forecasts as of a past date. */
  asOfTime?: number;
  /** Turns off a single question's timeline cursor, which takes horizontal touch drags. */
  nonInteractive?: boolean;
}) {
  const [cursorTimestamp, setCursorTimestamp] = useState<number | null>(null);
  const laborHubHover = useLaborHubChartHover();
  const isPrintMode = usePrintOverride();
  // On screen, only the preview activity cards render (top 4); expand to 10 when printing the full list.
  const visibleTimelineMarkers = timelineMarkers?.slice(
    0,
    isPrintMode ? 10 : 4
  );

  if (isMultipleChoicePost(postData) && !subQuestionId) {
    if (preferTimeline) {
      return (
        <DetailedMultipleChoiceChartCard
          question={postData.question}
          chartHeight={chartHeight ?? 250}
          hideTitle
        />
      );
    }
    return <PercentageForecastCard post={postData} forceColorful={false} />;
  }

  if (isGroupOfQuestionsPost(postData) && !subQuestionId) {
    if (preferTimeline) {
      return (
        <>
          {!!timelineSubtitle && (
            <div className="w-full text-sm font-[450] leading-tight text-gray-600 [text-wrap:pretty] dark:text-gray-600-dark">
              {timelineSubtitle}
            </div>
          )}
          <GroupTimeline
            group={postData.group_of_questions}
            chartHeight={chartHeight}
            timelineMarkers={visibleTimelineMarkers}
            activeTimelineMarkerId={laborHubHover?.hoveredActivityId ?? null}
            onTimelineMarkerEnter={(marker) =>
              laborHubHover?.setHoveredActivityId(
                marker.activityId ?? marker.id
              )
            }
            onTimelineMarkerLeave={() =>
              laborHubHover?.setHoveredActivityId(null)
            }
            defaultZoom={TimelineChartZoomOption.TwoMonths}
            yDomainOptions={yDomainOptions}
            actualCloseTime={asOfTime}
            isClosed={asOfTime !== undefined}
          />
        </>
      );
    }
    switch (postData.group_of_questions?.questions[0]?.type) {
      case QuestionType.Binary:
        return <PercentageForecastCard post={postData} forceColorful={false} />;
      case QuestionType.Numeric:
        if (
          postData.group_of_questions?.graph_type ===
          GroupOfQuestionsGraphType.FanGraph
        ) {
          // Check forecast availability for fan graphs
          const forecastAvailability = postData.group_of_questions
            ? getGroupForecastAvailability(
                postData.group_of_questions.questions
              )
            : null;

          // Hide chart if no forecasts or CP not yet revealed
          const shouldHideChart =
            forecastAvailability &&
            (forecastAvailability.isEmpty ||
              !!forecastAvailability.cpRevealsOn);

          if (shouldHideChart) {
            return null;
          }

          const sortedQuestions = sortGroupPredictionOptions(
            postData.group_of_questions?.questions,
            postData.group_of_questions
          );
          return (
            <TimeSeriesChart
              questions={sortedQuestions}
              height={chartHeight ?? 180}
            />
          );
        }
        return <NumericForecastCard post={postData} />;
      case QuestionType.Date:
        return (
          <DateForecastCard
            post={postData}
            questionsGroup={postData.group_of_questions}
          />
        );
      default:
        return null;
    }
  }
  const question = subQuestionId
    ? postData.group_of_questions?.questions.find(
        (question) => question.id === subQuestionId
      )
    : postData.question;

  if ((isQuestionPost(postData) || subQuestionId) && question) {
    if (preferTimeline) {
      const forecastAvailability = getQuestionForecastAvailability(question);
      return (
        <NumericTimeline
          aggregation={
            question.aggregations[question.default_aggregation_method]
          }
          resolution={question.resolution}
          resolveTime={question.actual_resolve_time}
          height={chartHeight ?? 180}
          questionType={question.type}
          actualCloseTime={getPostDrivenTime(question.actual_close_time)}
          scaling={question.scaling}
          onCursorChange={setCursorTimestamp}
          cursorTimestamp={cursorTimestamp}
          nonInteractive={nonInteractive}
          isEmptyDomain={
            forecastAvailability.isEmpty || !!forecastAvailability.cpRevealsOn
          }
          openTime={getPostDrivenTime(question.open_time)}
          unit={question.unit}
          tickFontSize={9}
          simplifiedCursor={false}
          inboundOutcomeCount={question.inbound_outcome_count}
          questionStatus={question.status}
          yDomainOptions={yDomainOptions}
        />
      );
    }
    switch (question.type) {
      case QuestionType.Binary:
        return (
          <BinaryQuestionPrediction question={question} canPredict={false} />
        );
      case QuestionType.Numeric:
      case QuestionType.Discrete:
      case QuestionType.Date:
        return (
          <ContinuousQuestionPrediction
            question={question}
            chartHeight={chartHeight}
          />
        );
      default:
        return null;
    }
  }

  return null;
}
