import "server-only";
import { isNil, uniq } from "lodash";
import type { ReactElement, ReactNode } from "react";

import {
  EmbedSize,
  getEmbedChartHeight,
} from "@/app/(embed)/questions/helpers/embed_chart_height";
import {
  getOgEmbedLayout,
  OG_HEIGHT,
  OG_WIDTH,
} from "@/app/(embed)/questions/helpers/embed_size";
import {
  ContinuousQuestionTypes,
  getEffectiveVisibleCount,
} from "@/constants/questions";
import {
  GroupOfQuestionsGraphType,
  GroupOfQuestionsPost,
  PostStatus,
  PostWithForecasts,
} from "@/types/post";
import {
  ForecastAvailability,
  QuestionType,
  QuestionWithForecasts,
  QuestionWithMultipleChoiceForecasts,
  QuestionWithNumericForecasts,
} from "@/types/question";
import { interFont } from "@/utils/og/fonts.server";
import { measureHeight, measureWidth } from "@/utils/og/measure.server";
import { OgTheme } from "@/utils/og/theme";
import {
  buildChoicesWithOthers,
  generateChoiceItemsFromMultipleChoiceForecast,
} from "@/utils/questions/choices";
import { getQuestionForecastAvailability } from "@/utils/questions/forecastAvailability";
import {
  getPostDrivenTime,
  isConditionalPost,
  isContinuousQuestion,
  isGroupOfQuestionsPost,
  isQuestionPost,
} from "@/utils/questions/helpers";

import { createOgContext, OgContext } from "./context";
import {
  getCPBoxKind,
  OgContinuousCPBox,
  OgCPBoxSizer,
} from "./continuous_cp_box";
import { buildFanPlot } from "./fan_chart";
import { OgFooter } from "./footer";
import { buildGroupPlot } from "./group_chart";
import {
  MOVEMENT_CHIP_MAX_WIDTH,
  OgBinaryGauge,
  OgCPMovementChip,
  OgTitle,
} from "./header";
import {
  buildMultipleChoiceChart,
  MC_TILE_GAP,
  OgMultipleChoiceLegend,
} from "./multiple_choice";
import { OgResolutionChip, isResolvedForHeader } from "./resolution_chip";
import { OgTimelineChart } from "./timeline_chart";

const CARD_PADDING = 20;

export async function renderQuestionOgCard(
  post: PostWithForecasts,
  theme: OgTheme
): Promise<ReactElement> {
  const ctx = createOgContext(theme);
  const { scale, contentWidth, baseHeight, size } = getOgEmbedLayout(post);
  // Mirrors EmbedScreen's spacing classes for binary/continuous cards.
  const isBinaryOrContinuous =
    !!post.question &&
    (post.question.type === QuestionType.Binary ||
      isContinuousQuestion(post.question));
  const innerWidth = contentWidth - CARD_PADDING * 2;

  const question = isQuestionPost(post) ? post.question : null;
  const movementWidth =
    question?.type === QuestionType.Binary
      ? Math.min(
          MOVEMENT_CHIP_MAX_WIDTH,
          await measureWidth(
            <OgCPMovementChip question={question} unit="%" ctx={ctx} />
          )
        )
      : undefined;
  const status =
    question && !isContinuousQuestion(question) ? (
      <OgHeaderCPStatus
        question={question}
        movementWidth={movementWidth}
        ctx={ctx}
      />
    ) : null;
  // The title and the CP status share the row and both shrink, the status
  // down to its min-content width (a wrapped resolution, a fixed gauge).
  const statusMinWidth = status ? await measureWidth(status, 1) : 0;
  const header = (
    <OgHeader
      post={post}
      status={status}
      statusMinWidth={statusMinWidth}
      ctx={ctx}
    />
  );
  // The embed reads the header height off the scaled card, and the chart
  // height is derived from it.
  const headerHeight = (await measureHeight(header, innerWidth)) * scale;
  const chartHeight = getEmbedChartHeight({
    post,
    ogMode: true,
    size,
    headerHeight,
  });
  const plot = await buildPlot({
    post,
    width: innerWidth,
    chartHeight,
    headerHeight,
    size,
    ctx,
  });

  return (
    <div
      style={{
        width: OG_WIDTH,
        height: OG_HEIGHT,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        backgroundColor: ctx.color("blue", 100),
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          flexShrink: 0,
          boxSizing: "border-box",
          width: contentWidth,
          height: baseHeight,
          padding: isBinaryOrContinuous
            ? `${CARD_PADDING}px ${CARD_PADDING}px 16px`
            : CARD_PADDING,
          gap: isBinaryOrContinuous ? 20 : 16,
          transform: `scale(${scale})`,
          transformOrigin: "center center",
          color: ctx.color("gray", 900),
          ...interFont(16, 400),
          lineHeight: "24px",
        }}
      >
        {header}
        {plot}
        <OgFooter post={post} ctx={ctx} />
      </div>
    </div>
  );
}

function OgHeader({
  post,
  status,
  statusMinWidth,
  ctx,
}: {
  post: PostWithForecasts;
  status: ReactNode;
  statusMinWidth: number;
  ctx: OgContext;
}) {
  const { maxLines, minHeight } = getTitleRules(post);
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
      <OgTitle
        title={post.title}
        maxLines={maxLines}
        minHeight={minHeight}
        ctx={ctx}
      />
      {/* The embed keeps this wrapper even when it renders nothing, so the
          gap still narrows the title. */}
      {status !== null && (
        <div
          style={{ display: "flex", flexShrink: 1, minWidth: statusMinWidth }}
        >
          {status}
        </div>
      )}
    </div>
  );
}

function getTitleRules(post: PostWithForecasts) {
  const twoLineMin = 2.5 * 20;
  if (isGroupOfQuestionsPost(post)) {
    const firstType = post.group_of_questions.questions[0]?.type;
    const isBinaryOrContinuous =
      firstType === QuestionType.Binary ||
      ContinuousQuestionTypes.some((t) => t === firstType);
    return isBinaryOrContinuous
      ? { maxLines: 2, minHeight: twoLineMin }
      : { maxLines: 3 };
  }
  if (isConditionalPost(post)) return { maxLines: 0 };
  if (!isQuestionPost(post)) return { maxLines: 3 };

  const q = post.question;
  if (q.type === QuestionType.MultipleChoice) {
    return { maxLines: 2, minHeight: twoLineMin };
  }
  if (q.type === QuestionType.Binary || isContinuousQuestion(q)) {
    return { maxLines: 4, minHeight: twoLineMin };
  }
  return { maxLines: 3 };
}

function OgHeaderCPStatus({
  question,
  movementWidth,
  ctx,
}: {
  question: QuestionWithForecasts;
  movementWidth?: number;
  ctx: OgContext;
}) {
  if (isResolvedForHeader(question)) {
    return <OgResolutionChip question={question} ctx={ctx} />;
  }
  if (question.type !== QuestionType.Binary) return null;

  const availability = getQuestionForecastAvailability(question);
  if (availability.cpRevealsOn) return null;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
      }}
    >
      <OgBinaryGauge
        question={question as QuestionWithNumericForecasts}
        ctx={ctx}
      />
      <OgCPMovementChip
        question={question}
        unit="%"
        width={movementWidth}
        ctx={ctx}
      />
    </div>
  );
}

async function buildPlot({
  post,
  width,
  chartHeight,
  headerHeight,
  size,
  ctx,
}: {
  post: PostWithForecasts;
  width: number;
  chartHeight: number;
  headerHeight: number;
  size: EmbedSize;
  ctx: OgContext;
}): Promise<ReactNode> {
  if (isGroupOfQuestionsPost(post)) {
    const group = post as GroupOfQuestionsPost<QuestionWithNumericForecasts>;
    if (
      group.group_of_questions.graph_type === GroupOfQuestionsGraphType.FanGraph
    ) {
      return buildFanPlot({ post: group, width, headerHeight, size, ctx });
    }
    return buildGroupPlot({ post: group, width, chartHeight, ctx });
  }
  if (!isQuestionPost(post)) return null;
  const question = post.question;
  const availability = getQuestionForecastAvailability(question);
  if (
    (availability.isEmpty && post.status !== PostStatus.OPEN) ||
    (availability.isAggregationsEmpty && post.status === PostStatus.APPROVED)
  ) {
    return null;
  }

  if (question.type === QuestionType.Binary) {
    return (
      <OgTimelineChart
        question={question as QuestionWithNumericForecasts}
        width={width}
        height={chartHeight}
        ctx={ctx}
      />
    );
  }

  if (question.type === QuestionType.MultipleChoice) {
    return buildMultipleChoicePlot({
      question: question as QuestionWithMultipleChoiceForecasts,
      availability,
      width,
      chartHeight,
      ctx,
    });
  }

  if (isContinuousQuestion(question)) {
    const numeric = question as QuestionWithNumericForecasts;
    // The CP box sits beside the timeline when there is a CP to show.
    const showBox =
      !availability.isEmpty &&
      !availability.cpRevealsOn &&
      !!getCPBoxKind(numeric);
    if (!showBox) {
      return (
        <OgTimelineChart
          question={numeric}
          width={width}
          height={chartHeight}
          ctx={ctx}
        />
      );
    }
    const boxWidth = await measureWidth(
      <OgCPBoxSizer question={numeric} ctx={ctx} />
    );
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <OgContinuousCPBox question={numeric} width={boxWidth} ctx={ctx} />
        <OgTimelineChart
          question={numeric}
          width={width - boxWidth - 12}
          height={chartHeight}
          ctx={ctx}
        />
      </div>
    );
  }

  return null;
}

async function buildMultipleChoicePlot({
  question,
  availability,
  width,
  chartHeight,
  ctx,
}: {
  question: QuestionWithMultipleChoiceForecasts;
  availability: ForecastAvailability;
  width: number;
  chartHeight: number;
  ctx: OgContext;
}): Promise<ReactNode> {
  const choiceItems = generateChoiceItemsFromMultipleChoiceForecast(
    question,
    ctx.t as unknown as Parameters<
      typeof generateChoiceItemsFromMultipleChoiceForecast
    >[1],
    {
      activeCount: getEffectiveVisibleCount(question.options?.length ?? 0),
      cpRevealsOn: availability.cpRevealsOn,
    }
  );
  const first = choiceItems[0];
  const timestamps = availability.cpRevealsOn
    ? (first?.userTimestamps ?? [])
    : uniq([
        ...(first?.aggregationTimestamps ?? []),
        ...(first?.userTimestamps ?? []),
      ]);
  const inactiveCount = choiceItems.filter((c) => !c.active).length;
  const embedChoices = buildChoicesWithOthers(
    choiceItems,
    ctx.t("othersCount", { count: inactiveCount })
  );
  const isResolvedView =
    !isNil(question.resolution) &&
    embedChoices.every((choice) => isNil(choice.resolution));
  const columnWidth = (width - MC_TILE_GAP) / 2;

  return (
    <div
      style={{ display: "flex", alignItems: "flex-start", gap: MC_TILE_GAP }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: columnWidth,
          minWidth: 0,
        }}
      >
        {isResolvedView ? (
          <OgResolutionChip question={question} ctx={ctx} />
        ) : (
          <OgMultipleChoiceLegend
            choices={embedChoices}
            visibleChoicesCount={embedChoices.length}
            ctx={ctx}
          />
        )}
      </div>
      {!isResolvedView && (
        <div style={{ display: "flex", width: columnWidth }}>
          {await buildMultipleChoiceChart({
            choices: buildChoicesWithOthers(embedChoices),
            timestamps,
            width: columnWidth,
            height: chartHeight,
            actualCloseTime: getPostDrivenTime(question.actual_close_time),
            openTime: getPostDrivenTime(question.open_time),
            forecastAvailability: availability,
            ctx,
          })}
        </div>
      )}
    </div>
  );
}
