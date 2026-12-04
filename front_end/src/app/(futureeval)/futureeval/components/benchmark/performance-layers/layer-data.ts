import type { BotDetails, LeaderboardEntry } from "@/types/scoring";

import {
  MIN_RESOLVED_FORECASTS,
  aggregateKind,
  entryLabel,
  getBaseModelName,
  getDisplayableAggregates,
  getDisplayableBots,
  getEntryReleaseDate,
} from "../../leaderboard/utils";

export const MIN_PRELIMINARY_QUESTIONS = 50;
export const TOP_CUSTOM_BOT_COUNT = 10;

export type ScoredPoint = {
  name: string;
  score: number;
  ciLower: number | null;
  ciUpper: number | null;
  questions: number;
  preliminary: boolean;
};

export type ModelPoint = ScoredPoint & {
  releaseDate: Date;
  isAgentTwin?: boolean;
};

export type AgentPair = {
  releaseDate: Date;
  agent: ScoredPoint;
  singlePrompt: ScoredPoint | null;
};

export const INDIVIDUAL_PRO_AGGREGATION_METHOD = "Individual Pro Average";

const HUMAN_BASELINE_NAMES = {
  pros: "Pro team",
  individualPros: "Individual Pro (average)",
  community: "Community Prediction",
} as const;

export type HumanBaseline = {
  kind: keyof typeof HUMAN_BASELINE_NAMES;
  name: string;
  score: number;
};

export type PerformanceLayers = {
  models: ModelPoint[];
  agentPairs: AgentPair[];
  harnesses: ScoredPoint[];
  topCustomBots: ScoredPoint[];
  otherCustomBots: ScoredPoint[];
  humanBaselines: HumanBaseline[];
};

function botDetails(entry: LeaderboardEntry): BotDetails | undefined {
  return entry.user?.metadata?.bot_details;
}

function toScoredPoint(entry: LeaderboardEntry, name: string): ScoredPoint {
  return {
    name,
    score: entry.score,
    ciLower: entry.ci_lower ?? null,
    ciUpper: entry.ci_upper ?? null,
    questions: entry.contribution_count ?? 0,
    preliminary: (entry.contribution_count ?? 0) < MIN_RESOLVED_FORECASTS,
  };
}

function normalizedBaseModel(entry: LeaderboardEntry): string {
  return getBaseModelName(entryLabel(entry)).toLowerCase();
}

function findSinglePromptTwin(
  agent: LeaderboardEntry,
  singlePromptBots: LeaderboardEntry[]
): LeaderboardEntry | null {
  const agentModel = entryLabel(agent).toLowerCase();
  const agentBaseModel = normalizedBaseModel(agent);
  const candidates = singlePromptBots.filter(
    (bot) => normalizedBaseModel(bot) === agentBaseModel
  );
  const exact = candidates.find(
    (bot) => entryLabel(bot).toLowerCase() === agentModel
  );
  if (exact) return exact;
  return (
    [...candidates].sort(
      (a, b) => (b.contribution_count ?? 0) - (a.contribution_count ?? 0)
    )[0] ?? null
  );
}

/**
 * Splits leaderboard entries into the chart's layers. Model bots follow the
 * existing display rules; agents and coding harnesses (bots flagged `is_agent`,
 * with or without a base model) and custom bots (not Metaculus bots) are shown
 * whenever they have scores, with agents under the usual question minimum
 * marked preliminary.
 */
export function buildPerformanceLayers(
  entries: LeaderboardEntry[],
  releaseCutoff: Date
): PerformanceLayers {
  const models = getDisplayableBots(entries)
    .filter((entry) => !botDetails(entry)?.is_agent)
    .map((entry) => {
      const releaseDate = getEntryReleaseDate(entry);
      if (!releaseDate) return null;
      return { ...toScoredPoint(entry, entryLabel(entry)), releaseDate };
    })
    .filter((point): point is ModelPoint => !!point)
    .filter((point) => point.releaseDate >= releaseCutoff)
    .sort((a, b) => a.releaseDate.getTime() - b.releaseDate.getTime());

  const singlePromptBots = entries.filter((entry) => {
    const details = botDetails(entry);
    return (
      details?.metac_bot &&
      !details.is_agent &&
      !!getEntryReleaseDate(entry) &&
      (entry.contribution_count ?? 0) >= MIN_PRELIMINARY_QUESTIONS
    );
  });

  const agentEntries = entries.filter(
    (entry) =>
      botDetails(entry)?.is_agent &&
      (entry.contribution_count ?? 0) >= MIN_PRELIMINARY_QUESTIONS
  );

  const agentPairs = agentEntries
    .filter((entry) => !!botDetails(entry)?.base_models?.length)
    .map((entry) => {
      const twin = findSinglePromptTwin(entry, singlePromptBots);
      const releaseDate =
        (twin && getEntryReleaseDate(twin)) ?? getEntryReleaseDate(entry);
      if (!releaseDate) return null;
      return {
        releaseDate,
        agent: toScoredPoint(
          entry,
          botDetails(entry)?.display_name ?? entryLabel(entry)
        ),
        singlePrompt: twin ? toScoredPoint(twin, entryLabel(twin)) : null,
      };
    })
    .filter((pair): pair is AgentPair => !!pair)
    .filter((pair) => pair.releaseDate >= releaseCutoff)
    .sort((a, b) => a.releaseDate.getTime() - b.releaseDate.getTime());

  const pairedSinglePromptNames = new Set(
    agentPairs.flatMap((pair) =>
      pair.singlePrompt ? [pair.singlePrompt.name] : []
    )
  );

  const harnesses = agentEntries
    .filter((entry) => !botDetails(entry)?.base_models?.length)
    .map((entry) =>
      toScoredPoint(
        entry,
        botDetails(entry)?.display_name ?? entry.user?.username ?? "Harness"
      )
    );

  const customBots = entries
    .filter(
      (entry) =>
        !!entry.user &&
        !botDetails(entry)?.metac_bot &&
        (entry.contribution_count ?? 0) >= MIN_RESOLVED_FORECASTS
    )
    .map((entry) => toScoredPoint(entry, entry.user?.username ?? ""))
    .sort((a, b) => b.score - a.score);

  const humanBaselines = getDisplayableAggregates(entries).flatMap(
    (entry): HumanBaseline[] => {
      const kind =
        entry.aggregation_method === INDIVIDUAL_PRO_AGGREGATION_METHOD
          ? "individualPros"
          : aggregateKind(entry);
      if (kind !== "community" && kind !== "pros" && kind !== "individualPros")
        return [];
      return [{ kind, name: HUMAN_BASELINE_NAMES[kind], score: entry.score }];
    }
  );

  return {
    models: models.map((point) => ({
      ...point,
      isAgentTwin: pairedSinglePromptNames.has(point.name),
    })),
    agentPairs,
    harnesses,
    topCustomBots: customBots.slice(0, TOP_CUSTOM_BOT_COUNT),
    otherCustomBots: customBots.slice(TOP_CUSTOM_BOT_COUNT),
    humanBaselines,
  };
}

export type FrontierPoint = { name: string; x: number; y: number };

/**
 * Models (and agents, at their pair's release date) that scored higher than
 * everything released before them. On a shared release date only the highest
 * score counts, so an agent and its single-prompt twin add one point, not two.
 */
export function frontierPoints(
  layers: PerformanceLayers,
  includeAgents: boolean
): FrontierPoint[] {
  const candidates: FrontierPoint[] = [
    ...layers.models.map((point) => ({
      name: point.name,
      x: +point.releaseDate,
      y: point.score,
    })),
    ...(includeAgents
      ? layers.agentPairs.map((pair) => ({
          name: pair.agent.name,
          x: +pair.releaseDate,
          y: pair.agent.score,
        }))
      : []),
  ].sort((a, b) => a.x - b.x || b.y - a.y);
  let bestSoFar = -Infinity;
  return candidates.filter((point) => {
    if (point.y <= bestSoFar) return false;
    bestSoFar = point.y;
    return true;
  });
}

export function formatInterval(point: ScoredPoint): string {
  if (point.ciLower === null || point.ciUpper === null) return "";
  const halfWidth = (point.ciUpper - point.ciLower) / 2;
  if (halfWidth <= 0) return "";
  return ` ± ${halfWidth.toFixed(1)}`;
}
