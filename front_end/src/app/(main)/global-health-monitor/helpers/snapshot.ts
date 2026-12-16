import { isNil } from "lodash";

import { PostWithForecasts } from "@/types/post";
import { QuestionWithForecasts } from "@/types/question";
import { lttb } from "@/utils/charts/lttb";
import { formatResolution } from "@/utils/formatters/resolution";

import {
  ChangeDirection,
  ChangeSentiment,
  ForecastPoint,
  computeChange,
  findQuestion,
  getChangeSentiment,
  readForecastAt,
  readHistorySeries,
  readLatestForecast,
} from "./forecast_values";
import {
  formatChange,
  formatEditionLabel,
  formatEditionMonth,
  formatInterval,
  formatPublishedDate,
  formatValue,
} from "./format";
import { snapshotPostsAt } from "./snapshot_posts";
import {
  GHM_VALUE_KEYS,
  GHM_VALUES,
  GhmValueKey,
  ValueRef,
} from "../config/questions";
import { Edition } from "../editions/types";

const SPARKLINE_POINTS = 40;

export type TokenChange = {
  text: string;
  direction: ChangeDirection;
  sentiment: ChangeSentiment;
};

export type TokenDatum = {
  key: GhmValueKey;
  postId: number;
  title: string;
  subtitle: string | null;
  value: number | null;
  display: string | null;
  interval: string | null;
  change: TokenChange | null;
  // Start (seconds) of the aggregate the value comes from.
  asOf: number | null;
  // End (seconds) of the latest aggregate when forecasts have lapsed.
  lapsedSince: number | null;
  frozen: boolean;
  resolution: {
    display: string;
    // Set for binary outcomes so the UI can translate them.
    binaryOutcome: "yes" | "no" | null;
    forecastWas: string | null;
  } | null;
  sparkline: [number, number][];
};

export type EditionLabel = {
  slug: string;
  // "September 2026", in the page locale.
  label: string;
  // "Sep 2026", in the page locale.
  abbreviatedLabel: string;
  // "September", for English prose.
  shortLabel: string;
  // "September 17, 2026", in the page locale.
  published: string;
};

type GhmValues = Partial<Record<GhmValueKey, TokenDatum>>;

export type GhmSnapshot = {
  // Live in the latest edition, for its cards and charts.
  values: GhmValues;
  // As of publication, so the edition's wording stays true while it's live.
  textValues: GhmValues;
  edition: EditionLabel;
  compareEdition: EditionLabel | null;
  isLatest: boolean;
  // Newest first.
  editions: EditionLabel[];
};

type BuildParams = {
  posts: Map<number, PostWithForecasts>;
  editions: Edition[];
  edition: Edition;
  previousEdition: Edition | null;
  isLatest: boolean;
  locale: string;
};

type BuildContext = BuildParams & { nowSeconds: number };

function toSeconds(iso: string) {
  return Math.floor(Date.parse(iso) / 1000);
}

function getEditionLabel(edition: Edition, locale: string): EditionLabel {
  return {
    slug: edition.slug,
    label: formatEditionLabel(edition.slug, locale),
    abbreviatedLabel: formatEditionLabel(edition.slug, locale, "short"),
    shortLabel: formatEditionMonth(edition.slug),
    published: formatPublishedDate(edition.asOf, locale),
  };
}

function frozenPoint(edition: Edition, key: GhmValueKey): ForecastPoint | null {
  const frozen = edition.frozen?.[key];
  if (!frozen || isNil(frozen.value)) {
    return null;
  }
  const timestamp = toSeconds(edition.asOf);
  return {
    value: frozen.value,
    lower: frozen.lower ?? null,
    upper: frozen.upper ?? null,
    bound: frozen.bound ?? null,
    option: frozen.option ?? null,
    startTime: timestamp,
    endTime: null,
  };
}

function readEditionPoint(
  question: QuestionWithForecasts,
  ref: ValueRef,
  edition: Edition,
  key: GhmValueKey,
  option?: string | null
): { point: ForecastPoint; frozen: boolean; lapsed: boolean } | null {
  const frozen = frozenPoint(edition, key);
  const optionMatches =
    ref.option !== "top" || !option || frozen?.option === option;
  if (frozen && optionMatches) {
    return { point: frozen, frozen: true, lapsed: false };
  }
  const historical = readForecastAt(
    question,
    ref,
    toSeconds(edition.asOf),
    option
  );
  return historical
    ? { point: historical.point, frozen: false, lapsed: historical.lapsed }
    : null;
}

function formatDisplay(ref: ValueRef, point: ForecastPoint) {
  const value = formatValue(ref, point.value, point.bound);
  return ref.option === "top" && point.option
    ? `${point.option} (${value})`
    : value;
}

function readResolution(
  question: QuestionWithForecasts,
  ref: ValueRef,
  locale: string
): TokenDatum["resolution"] {
  if (isNil(question.resolution)) {
    return null;
  }
  const closeTime = question.actual_close_time ?? question.scheduled_close_time;
  const atClose = closeTime
    ? readForecastAt(question, ref, toSeconds(closeTime))
    : null;
  const outcome = String(question.resolution);
  return {
    binaryOutcome: outcome === "yes" || outcome === "no" ? outcome : null,
    display: formatResolution({
      resolution: question.resolution,
      questionType: question.type,
      locale,
      actual_resolve_time: question.actual_resolve_time ?? null,
      scaling: question.scaling,
      unit: question.unit,
    }),
    forecastWas: atClose ? formatDisplay(ref, atClose.point) : null,
  };
}

function buildDatum(
  key: GhmValueKey,
  post: PostWithForecasts,
  question: QuestionWithForecasts,
  context: BuildContext
): TokenDatum {
  const ref: ValueRef = GHM_VALUES[key];
  const { edition, previousEdition, isLatest, locale, nowSeconds } = context;

  let point: ForecastPoint | null;
  let frozen = false;
  let lapsedSince: number | null = null;

  if (isLatest) {
    point = readLatestForecast(question, ref);
    if (point && !isNil(point.endTime) && point.endTime <= nowSeconds) {
      lapsedSince = point.endTime;
    }
  } else {
    const atEdition = readEditionPoint(question, ref, edition, key);
    point = atEdition?.point ?? null;
    frozen = atEdition?.frozen ?? false;
    if (atEdition?.lapsed && point && !isNil(point.endTime)) {
      lapsedSince = point.endTime;
    }
  }

  // Past editions get posts as of their asOf, which keep only resolutions known by then.
  const resolution = readResolution(question, ref, locale);
  const previous =
    previousEdition && point
      ? readEditionPoint(question, ref, previousEdition, key, point.option)
      : null;
  // Kept once a question resolves so Trend prose still follows the measured move; the chips
  // show the outcome in its place.
  const change = computeChange(ref, point?.value, previous?.point.value);

  const series = lttb(
    readHistorySeries(question, ref, point?.option ?? null),
    SPARKLINE_POINTS
  );

  return {
    key,
    postId: post.id,
    title: post.title,
    subtitle: ref.subQuestionId ? question.label : point?.option ?? null,
    value: point?.value ?? null,
    display: point ? formatDisplay(ref, point) : null,
    interval: point ? formatInterval(ref, point.lower, point.upper) : null,
    change: change
      ? {
          text: formatChange(change),
          direction: change.direction,
          sentiment: getChangeSentiment(ref.tone, change.direction),
        }
      : null,
    asOf: point?.startTime ?? null,
    lapsedSince,
    frozen,
    resolution,
    sparkline: series.map(({ x, y }) => [x, y] as [number, number]),
  };
}

function buildValues(context: BuildContext): GhmValues {
  const values: GhmValues = {};
  for (const key of GHM_VALUE_KEYS) {
    const ref: ValueRef = GHM_VALUES[key];
    const post = context.posts.get(ref.postId);
    const question = findQuestion(post, ref);
    if (post && question) {
      values[key] = buildDatum(key, post, question, context);
    }
  }
  return values;
}

export function buildGhmSnapshot(
  params: BuildParams,
  nowSeconds = Math.floor(Date.now() / 1000)
): GhmSnapshot {
  const { posts, editions, edition, previousEdition, isLatest, locale } =
    params;
  const context: BuildContext = { ...params, nowSeconds };
  const values = buildValues(context);
  // Past editions already get posts as of publication.
  const textValues = isLatest
    ? buildValues({
        ...context,
        posts: snapshotPostsAt(posts, toSeconds(edition.asOf), {}),
        isLatest: false,
      })
    : values;

  return {
    values,
    textValues,
    edition: getEditionLabel(edition, locale),
    compareEdition: previousEdition
      ? getEditionLabel(previousEdition, locale)
      : null,
    isLatest,
    editions: editions.map((item) => getEditionLabel(item, locale)),
  };
}
