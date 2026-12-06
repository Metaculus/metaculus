import type { BotDetails, LeaderboardEntry } from "@/types/scoring";

import {
  INDIVIDUAL_PRO_AGGREGATION_METHOD,
  buildPerformanceLayers,
  frontierPoints,
} from "../layer-data";

const CUTOFF = new Date("2024-01-01");

let nextUserId = 1;

function entry(
  overrides: Partial<LeaderboardEntry> & {
    username?: string;
    botDetails?: Partial<BotDetails> | null;
  }
): LeaderboardEntry {
  const { username, botDetails, ...rest } = overrides;
  const user =
    username === undefined
      ? null
      : ({
          id: nextUserId++,
          username,
          is_bot: true,
          metadata: botDetails ? { bot_details: botDetails } : undefined,
        } as unknown as LeaderboardEntry["user"]);
  return {
    user,
    aggregation_method: null,
    score: 0,
    rank: null,
    ci_lower: null,
    ci_upper: null,
    exclusion_status: 0,
    medal: null,
    prize: null,
    coverage: 0,
    contribution_count: 200,
    calculated_on: "2026-12-01",
    ...rest,
  };
}

function modelBot(
  name: string,
  releaseDate: string,
  score: number,
  contributionCount = 200
): LeaderboardEntry {
  return entry({
    username: `metac-${name}`,
    score,
    contribution_count: contributionCount,
    botDetails: {
      metac_bot: true,
      display_in_leaderboard: true,
      base_models: [{ name, releaseDate }],
    },
  });
}

function agentBot(
  name: string,
  releaseDate: string,
  score: number,
  contributionCount = 134
): LeaderboardEntry {
  return entry({
    username: `metac-agent-${name}`,
    score,
    contribution_count: contributionCount,
    botDetails: {
      metac_bot: true,
      is_agent: true,
      display_in_leaderboard: false,
      display_name: `${name} Agent`,
      base_models: [{ name, releaseDate }],
    },
  });
}

function customBot(username: string, score: number, contributionCount = 200) {
  return entry({ username, score, contribution_count: contributionCount });
}

describe("buildPerformanceLayers", () => {
  it("keeps displayable model bots and leaves agents out of the model layer", () => {
    const layers = buildPerformanceLayers(
      [
        modelBot("GPT-4o", "2024-05-13", 0),
        modelBot("Old Model", "2023-06-01", 2),
        modelBot("Thin Model", "2026-10-01", 5, 40),
        agentBot("Kimi K3 High", "2026-07-16", 6.7),
      ],
      CUTOFF
    );

    expect(layers.models.map((point) => point.name)).toEqual(["GPT-4o"]);
  });

  it("pairs an agent with the single-prompt bot of the same base model", () => {
    const layers = buildPerformanceLayers(
      [
        modelBot("Kimi K3", "2026-07-16", 3.2),
        modelBot("Qwen 3.8 Max", "2026-08-03", 0.9),
        modelBot("Qwen 3.8 Flash", "2026-08-26", 1.5),
        agentBot("Kimi K3 High", "2026-07-16", 6.7),
        agentBot("Qwen 3.8 Max High", "2026-09-03", 6.0),
      ],
      CUTOFF
    );

    expect(
      layers.agentPairs.map((pair) => ({
        agent: pair.agent.name,
        single: pair.singlePrompt?.name,
        releaseDate: pair.releaseDate.toISOString().slice(0, 10),
        preliminary: pair.agent.preliminary,
      }))
    ).toEqual([
      {
        agent: "Kimi K3 High Agent",
        single: "Kimi K3",
        releaseDate: "2026-07-16",
        preliminary: true,
      },
      {
        agent: "Qwen 3.8 Max High Agent",
        single: "Qwen 3.8 Max",
        releaseDate: "2026-08-03",
        preliminary: true,
      },
    ]);
    expect(
      layers.models.map((point) => [point.name, point.isAgentTwin])
    ).toEqual([
      ["Kimi K3", true],
      ["Qwen 3.8 Max", true],
      ["Qwen 3.8 Flash", false],
    ]);
  });

  it("prefers an exact base-model match and keeps unmatched agents without an arrow", () => {
    const layers = buildPerformanceLayers(
      [
        modelBot("Claude Opus 5.5", "2026-09-22", 4.0, 300),
        modelBot("Claude Opus 5.5 High", "2026-09-22", 5.3, 158),
        agentBot("Claude Opus 5.5 High", "2026-09-22", 8.1),
        agentBot("GPT 6 Sol High", "2026-09-22", 6.7),
        agentBot("Muse Wonder High", "2026-10-12", 8.3, 4),
      ],
      CUTOFF
    );

    expect(
      layers.agentPairs.map((pair) => [
        pair.agent.name,
        pair.singlePrompt?.name ?? null,
      ])
    ).toEqual([
      ["Claude Opus 5.5 High Agent", "Claude Opus 5.5 High"],
      ["GPT 6 Sol High Agent", null],
    ]);
  });

  it("puts coding harnesses and custom bots in the column layers", () => {
    const layers = buildPerformanceLayers(
      [
        entry({
          username: "metac-claude-code-latest",
          score: 7.6,
          contribution_count: 134,
          botDetails: {
            metac_bot: true,
            is_agent: true,
            display_in_leaderboard: false,
            display_name: "Claude Code Latest",
          },
        }),
        entry({
          username: "metac-uniform-probability-bot",
          score: -17.7,
          botDetails: { metac_bot: true, display_in_leaderboard: false },
        }),
        ...Array.from({ length: 12 }, (_, index) =>
          customBot(`custom-${index}`, index)
        ),
        customBot("thin-custom", 50, 149),
      ],
      CUTOFF
    );

    expect(layers.harnesses.map((point) => point.name)).toEqual([
      "Claude Code Latest",
    ]);
    expect(layers.topCustomBots.map((point) => point.name)).toEqual(
      Array.from({ length: 10 }, (_, index) => `custom-${11 - index}`)
    );
    expect(layers.otherCustomBots.map((point) => point.name)).toEqual([
      "custom-1",
      "custom-0",
    ]);
  });

  it("reads the Pro team, individual Pro and Community aggregates as human baselines", () => {
    const layers = buildPerformanceLayers(
      [
        entry({ aggregation_method: "Pro Aggregate", score: 29.5 }),
        entry({
          aggregation_method: INDIVIDUAL_PRO_AGGREGATION_METHOD,
          score: 26.9,
        }),
        entry({ aggregation_method: "Community Aggregate", score: 11.7 }),
        entry({
          aggregation_method: "Community Aggregate",
          score: 9,
          contribution_count: 20,
        }),
      ],
      CUTOFF
    );

    expect(
      layers.humanBaselines.map((baseline) => [
        baseline.kind,
        baseline.name,
        baseline.score,
      ])
    ).toEqual([
      ["pros", "Pro team", 29.5],
      ["individualPros", "Individual Pro (average)", 26.9],
      ["community", "Community Prediction", 11.7],
    ]);
  });
});

describe("frontierPoints", () => {
  const layers = buildPerformanceLayers(
    [
      modelBot("GPT-4o", "2024-05-13", 0),
      modelBot("Kimi K3", "2026-07-16", 3.2),
      modelBot("Qwen 3.8 Max", "2026-08-03", 0.9),
      modelBot("Claude Opus 5.5", "2026-09-22", 5.0),
      agentBot("Kimi K3 High", "2026-07-16", 6.7),
      agentBot("Qwen 3.8 Max High", "2026-09-03", 6.0),
    ],
    CUTOFF
  );

  it("lets agents set the frontier and counts one point per release date", () => {
    expect(frontierPoints(layers, true).map((point) => point.name)).toEqual([
      "GPT-4o",
      "Kimi K3 High Agent",
    ]);
  });

  it("uses models alone when agents are hidden", () => {
    expect(frontierPoints(layers, false).map((point) => point.name)).toEqual([
      "GPT-4o",
      "Kimi K3",
      "Claude Opus 5.5",
    ]);
  });
});
