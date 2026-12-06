"use client";

import { useMemo, useState } from "react";

import type { LeaderboardEntry } from "@/types/scoring";
import cn from "@/utils/core/cn";

import { buildPerformanceLayers, type PerformanceLayers } from "./layer-data";
import {
  PerformanceLayersChart,
  type LayerKey,
} from "./performance-layers-chart";
import { FE_COLORS, FE_TYPOGRAPHY } from "../../../theme";

const BOT_RELEASE_CUTOFF = new Date("2024-01-01");

type ToggleDefinition = {
  key: LayerKey;
  label: string;
  swatch: "dot" | "diamond" | "square" | "smallDot" | "dash" | "dottedLine";
  colorClass: string;
  hasData: (layers: PerformanceLayers) => boolean;
};

const TOGGLES: ToggleDefinition[] = [
  {
    key: "models",
    label: "AI Models",
    swatch: "dot",
    colorClass: "bg-[#008C83] dark:bg-[#23FBE3]",
    hasData: (layers) => layers.models.length > 0,
  },
  {
    key: "agents",
    label: "Agents (single prompt → agent)",
    swatch: "diamond",
    colorClass: "bg-[#00564F] dark:bg-[#A6FFF4]",
    hasData: (layers) => layers.agentPairs.length > 0,
  },
  {
    key: "harnesses",
    label: "Coding harnesses",
    swatch: "diamond",
    colorClass: "bg-orange-700 dark:bg-orange-700-dark",
    hasData: (layers) => layers.harnesses.length > 0,
  },
  {
    key: "topCustomBots",
    label: "Top 10 Custom Bots",
    swatch: "square",
    colorClass: "bg-gray-800 dark:bg-gray-800-dark",
    hasData: (layers) => layers.topCustomBots.length > 0,
  },
  {
    key: "otherCustomBots",
    label: "Other Custom Bots",
    swatch: "smallDot",
    colorClass: "bg-gray-500 dark:bg-gray-500-dark",
    hasData: (layers) => layers.otherCustomBots.length > 0,
  },
  {
    key: "pros",
    label: "Pro team",
    swatch: "dash",
    colorClass: "border-purple-700 dark:border-purple-700-dark",
    hasData: (layers) =>
      layers.humanBaselines.some((baseline) => baseline.kind === "pros"),
  },
  {
    key: "individualPros",
    label: "Individual Pro",
    swatch: "dottedLine",
    colorClass: "border-purple-700 dark:border-purple-700-dark",
    hasData: (layers) =>
      layers.humanBaselines.some(
        (baseline) => baseline.kind === "individualPros"
      ),
  },
  {
    key: "community",
    label: "Community Prediction",
    swatch: "dash",
    colorClass: "border-purple-700 dark:border-purple-700-dark",
    hasData: (layers) =>
      layers.humanBaselines.some((baseline) => baseline.kind === "community"),
  },
  {
    key: "trend",
    label: "Frontier Model Trend",
    swatch: "dash",
    colorClass: "border-mc-option-3 dark:border-mc-option-3-dark",
    hasData: (layers) => layers.models.length > 1,
  },
];

const ALL_VISIBLE: Record<LayerKey, boolean> = {
  models: true,
  agents: true,
  harnesses: true,
  topCustomBots: true,
  otherCustomBots: true,
  pros: true,
  individualPros: true,
  community: true,
  trend: true,
};

const SWATCH_CLASSES: Record<ToggleDefinition["swatch"], string> = {
  dot: "h-2.5 w-2.5 rounded-full",
  diamond: "h-2 w-2 rotate-45",
  square: "h-2.5 w-2.5",
  smallDot: "h-1.5 w-1.5 rounded-full opacity-60",
  dash: "h-0 w-4 border-t-2 border-dashed",
  dottedLine: "h-0 w-4 border-t-2 border-dotted",
};

type Props = { entries: LeaderboardEntry[] };

const FutureEvalPerformanceLayers: React.FC<Props> = ({ entries }) => {
  const layers = useMemo(
    () => buildPerformanceLayers(entries, BOT_RELEASE_CUTOFF),
    [entries]
  );
  const [visible, setVisible] = useState(ALL_VISIBLE);
  const [hoverText, setHoverText] = useState<string | null>(null);

  const toggles = TOGGLES.filter((toggle) => toggle.hasData(layers));
  const hasPreliminary = layers.agentPairs.some(
    (pair) => pair.agent.preliminary || pair.singlePrompt?.preliminary
  );
  const hasColumn =
    layers.topCustomBots.length > 0 || layers.harnesses.length > 0;

  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2">
        {toggles.map((toggle) => {
          const isOn = visible[toggle.key];
          return (
            <button
              key={toggle.key}
              type="button"
              aria-pressed={isOn}
              onClick={() => {
                setHoverText(null);
                setVisible((previous) => ({
                  ...previous,
                  [toggle.key]: !previous[toggle.key],
                }));
              }}
              className={cn(
                "flex min-h-9 items-center gap-2 rounded-full border-2 px-3 text-xs font-medium transition-opacity",
                isOn
                  ? "border-gray-800 bg-gray-0 text-gray-900 dark:border-gray-800-dark dark:bg-gray-0-dark dark:text-gray-900-dark"
                  : "border-gray-300 bg-gray-100 text-gray-600 opacity-70 dark:border-gray-300-dark dark:bg-gray-100-dark dark:text-gray-600-dark"
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "inline-block shrink-0",
                  SWATCH_CLASSES[toggle.swatch],
                  toggle.colorClass
                )}
              />
              {toggle.label}
            </button>
          );
        })}
      </div>

      <p
        className={cn("m-0 mt-3 min-h-5 text-sm", FE_COLORS.textMuted)}
        aria-live="polite"
      >
        {hoverText ?? "Hover any point for its score and 95% interval."}
      </p>

      <PerformanceLayersChart
        layers={layers}
        visible={visible}
        onHoverTextChange={setHoverText}
      />

      <p
        className={cn("m-0 mt-2", FE_TYPOGRAPHY.bodySmall, FE_COLORS.textMuted)}
      >
        Scores are skill points per question, relative to GPT-4o (0); higher is
        better. Models are plotted at their release date.
        {hasColumn &&
          " Custom Bots and coding harnesses have no release date, so they sit in their own column, scored on their last 5 months."}
        {hasPreliminary &&
          " Agents and hollow single-prompt dots with fewer than 150 resolved questions are preliminary."}{" "}
        The trend line is a straight-line fit through the models and agents that
        were the best when released (agents count while they are shown).
      </p>
    </div>
  );
};

export default FutureEvalPerformanceLayers;
