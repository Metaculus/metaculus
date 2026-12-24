import "server-only";
import { cache } from "react";

import ServerPostsApi from "@/services/api/posts/posts.server";
import { PostWithForecasts } from "@/types/post";
import { QuestionWithNumericForecasts } from "@/types/question";
import { scaleInternalLocation } from "@/utils/math";
import { getPostLink } from "@/utils/navigation";

import { LABOR_HUB_REVALIDATE_SECONDS } from "../../helpers/labor_hub_posts";
import { type ForecastHistory, STATE_HISTORY } from "../data/history";
import {
  ALL_STATE_POST_IDS,
  getTopForecasts,
  regionOfQuestion,
  StateConfig,
  StateForecastConfig,
  STATES,
  UNEMPLOYMENT_KEY,
} from "../data/states";

export type ForecastValue = {
  median: number;
  lower: number | null;
  upper: number | null;
  forecasterCount: number;
  /** Unix seconds of the latest aggregate. */
  updatedAt: number;
};

export type RegionValue = {
  region: string;
  value: ForecastValue | null;
  history: ForecastHistory | null;
  url: string;
};

export type StateForecast = StateForecastConfig & {
  /** Null while the community prediction is hidden or missing. */
  value: ForecastValue | null;
  /** Public history in the question's own definition, when pulled. */
  history: ForecastHistory | null;
  /** Every region of a group post, the state's own included. */
  regions: RegionValue[];
  url: string | null;
};

export type StatePageData = {
  top: StateForecast[];
  own: StateForecast[];
  /** Unix seconds of the newest aggregate shown on the page. */
  updatedAt: number | null;
};

const fetchStatePosts = cache(async () => {
  const { results: posts } = await ServerPostsApi.getPostsWithCPAnonymous(
    { ids: ALL_STATE_POST_IDS, limit: ALL_STATE_POST_IDS.length },
    { next: { revalidate: LABOR_HUB_REVALIDATE_SECONDS } }
  );
  return new Map(posts.map((post) => [post.id, post]));
});

function readValue(
  question: QuestionWithNumericForecasts | undefined
): ForecastValue | null {
  if (!question) return null;
  const latest =
    question.aggregations[question.default_aggregation_method]?.latest;
  const center = latest?.centers?.[0];
  if (!latest || center == null) return null;

  const scale = (x: number | null | undefined) =>
    x == null ? null : scaleInternalLocation(x, question.scaling);

  return {
    median: scaleInternalLocation(center, question.scaling),
    lower: scale(latest.interval_lower_bounds?.[0]),
    upper: scale(latest.interval_upper_bounds?.[0]),
    forecasterCount: latest.forecaster_count,
    updatedAt: latest.start_time,
  };
}

function findHistory(region: string, key: string): ForecastHistory | null {
  return STATE_HISTORY[region]?.[key] ?? null;
}

function resolveForecast(
  config: StateForecastConfig,
  stateName: string,
  post: PostWithForecasts | undefined
): StateForecast {
  const history = findHistory(config.regionLabel ?? stateName, config.key);
  if (!post) return { ...config, value: null, history, regions: [], url: null };

  if (post.group_of_questions) {
    const questions = post.group_of_questions
      .questions as QuestionWithNumericForecasts[];
    const ownId = config.regionLabel
      ? config.regionQuestionIds?.[config.regionLabel]
      : undefined;
    const own = questions.find((q) => q.id === ownId);
    return {
      ...config,
      value: readValue(own),
      history,
      regions: questions.map((q) => {
        const region = regionOfQuestion(config, q.id) ?? q.label;
        return {
          region,
          value: readValue(q),
          history: findHistory(region, config.key),
          url: getPostLink(post, q.id),
        };
      }),
      url: getPostLink(post, own?.id),
    };
  }

  return {
    ...config,
    value: readValue(post.question as QuestionWithNumericForecasts),
    history,
    regions: [],
    url: getPostLink(post),
  };
}

export async function fetchStatePageData(
  state: StateConfig
): Promise<StatePageData> {
  const postsById = await fetchStatePosts();
  const resolve = (config: StateForecastConfig) =>
    resolveForecast(config, state.name, postsById.get(config.postId));

  // Unemployment insurance is one post per state, so its regions come from
  // every state's own post rather than from a group.
  const withUnemploymentRegions = (forecast: StateForecast): StateForecast => {
    if (forecast.key !== UNEMPLOYMENT_KEY) return forecast;
    const regions = STATES.flatMap((other) => {
      const post = postsById.get(other.unemploymentPostId);
      if (!post) return [];
      return [
        {
          region: other.name,
          value: readValue(post.question as QuestionWithNumericForecasts),
          history: findHistory(other.name, UNEMPLOYMENT_KEY),
          url: getPostLink(post),
        },
      ];
    });
    return { ...forecast, regionLabel: state.name, regions };
  };

  const top = getTopForecasts(state).map(resolve).map(withUnemploymentRegions);
  const own = state.ownForecasts.map(resolve);
  const times = [...top, ...own].flatMap((forecast) =>
    forecast.value ? [forecast.value.updatedAt] : []
  );

  return {
    top,
    own,
    updatedAt: times.length ? Math.max(...times) : null,
  };
}
