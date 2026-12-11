import { AggregationMethod, AggregationOption } from "./types";

export const AGGREGATION_EXPLORER_OPTIONS: readonly AggregationOption[] = [
  {
    id: AggregationMethod.recency_weighted,
    labelKey: "recencyWeighted",
    supportsBotToggle: true,
    supportsUserIds: true,
  },
  {
    id: AggregationMethod.joined_before_date,
    labelKey: "cohortJoinedBeforeDate",
    requiresDate: true,
    isStaffOnly: true,
    supportsBotToggle: true,
    basedOn: AggregationMethod.recency_weighted,
  },
  {
    id: AggregationMethod.unweighted,
    labelKey: "unweighted",
    supportsBotToggle: true,
    supportsUserIds: true,
  },
  {
    id: AggregationMethod.reputation_weighted,
    labelKey: "reputationWeightedLabel",
    isStaffOnly: true,
    supportsBotToggle: true,
    supportsUserIds: true,
  },
  {
    id: AggregationMethod.metaculus_prediction,
    labelKey: "metaculusPredictionLabel",
    isDeprecated: true,
  },
  {
    id: AggregationMethod.metaculus_pros,
    labelKey: "metaculusProsLabel",
    basedOn: AggregationMethod.recency_weighted,
  },
  {
    id: "medalists_parent",
    labelKey: "medalists",
    basedOn: AggregationMethod.recency_weighted,
    childSelector: {
      labelKey: "medalTier",
      options: [
        { id: AggregationMethod.medalists, labelKey: "allMedals" },
        { id: AggregationMethod.silver_medalists, labelKey: "silverAndGold" },
        { id: AggregationMethod.gold_medalists, labelKey: "goldOnly" },
      ],
    },
  },
];

export const AGGREGATION_OPTION_BY_ID = new Map<string, AggregationOption>(
  AGGREGATION_EXPLORER_OPTIONS.flatMap((o) => {
    const entries: [string, AggregationOption][] = [[o.id, o]];
    if (o.childSelector) {
      for (const child of o.childSelector.options) {
        entries.push([
          child.id,
          {
            ...child,
            supportsBotToggle: o.supportsBotToggle,
            supportsUserIds: o.supportsUserIds,
          },
        ]);
      }
    }
    return entries;
  })
);

export const PARENT_OPTION_BY_CHILD_ID = new Map<string, AggregationOption>(
  AGGREGATION_EXPLORER_OPTIONS.flatMap(
    (o) =>
      o.childSelector?.options.map((child): [string, AggregationOption] => [
        child.id,
        o,
      ]) ?? []
  )
);
