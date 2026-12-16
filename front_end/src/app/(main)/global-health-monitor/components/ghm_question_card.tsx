import { BasicQuestionContent } from "@/app/(main)/labor-hub/components/question_cards/basic_question";
import { FlippableQuestionCard } from "@/app/(main)/labor-hub/components/question_cards/flippable_question_card";
import { NoQuestionPlaceholder } from "@/app/(main)/labor-hub/components/question_cards/placeholder";
import {
  getLeftIcon,
  getRightIcon,
} from "@/app/(main)/labor-hub/components/question_cards/question";
import { QuestionCard } from "@/app/(main)/labor-hub/components/question_cards/question_card";
import ConsumerTileClient from "@/app/(main)/midterms-2026/components/consumer_tile_client";
import { PostWithForecasts } from "@/types/post";
import { QuestionType, QuestionWithForecasts } from "@/types/question";

import { CardChange, NewCardLabel } from "./card_change";
import { GhmValueKey } from "../config/questions";

const CHART_HEIGHT = 180;
const TILE_SCALE = 1.2;

function SnapshotView({
  post,
  cpLabel,
}: {
  post: PostWithForecasts;
  cpLabel?: string;
}) {
  const question = post.question as QuestionWithForecasts | undefined;

  // The question-page prediction views scale up on desktop and overflow a card, so
  // single questions use the compact consumer tile (as Midterms' WatchCard does).
  if (question && question.type !== QuestionType.MultipleChoice) {
    return (
      <div
        className="flex w-full items-center justify-center overflow-hidden"
        style={{ height: CHART_HEIGHT }}
      >
        <div
          style={{
            transform: `scale(${TILE_SCALE})`,
            transformOrigin: "center",
          }}
        >
          <ConsumerTileClient question={question} cpLabel={cpLabel} />
        </div>
      </div>
    );
  }

  return <BasicQuestionContent postData={post} chartHeight={CHART_HEIGHT} />;
}

export function GhmQuestionCard({
  postId,
  post,
  value,
  isNew = false,
  asOfTime,
  cpLabel,
  startOnTimeline = false,
  className,
}: {
  postId: number;
  post: PostWithForecasts | undefined;
  value?: GhmValueKey;
  // New in this edition: labeled as such instead of showing a change.
  isNew?: boolean;
  // Past editions end their timelines at publication (ms).
  asOfTime?: number;
  // Past editions label numeric forecasts as taken at publication.
  cpLabel?: string;
  // Opens on the timeline instead of the current forecast.
  startOnTimeline?: boolean;
  className?: string;
}) {
  if (!post) {
    return (
      <QuestionCard postIds={[postId]} className={className}>
        <NoQuestionPlaceholder />
      </QuestionCard>
    );
  }

  return (
    <FlippableQuestionCard
      title={post.short_title || post.title}
      variant="secondary"
      postIds={[post.id]}
      className={className}
      subheader={
        isNew ? (
          <NewCardLabel />
        ) : value ? (
          <CardChange value={value} />
        ) : undefined
      }
      leftIcon={getLeftIcon(post)}
      rightIcon={getRightIcon(post)}
      defaultSide={startOnTimeline ? "right" : "left"}
      leftContent={<SnapshotView post={post} cpLabel={cpLabel} />}
      rightContent={
        <BasicQuestionContent
          postData={post}
          preferTimeline
          chartHeight={CHART_HEIGHT}
          asOfTime={asOfTime}
        />
      }
    />
  );
}
