import {
  ALL_TYPES,
  BINARY_ONLY_EXAMPLE,
  DiffDatum,
  SEASON_DETAILS,
} from "./config";

export const PROS_VS_BOTS_CSV_PATH = "/futureeval/data/pros-vs-bots.csv";

export type ProsVsBotsRow = {
  season: string;
  questionTypes: "All question types" | "Binary only";
  botQuestions: number;
  questions: number;
  botTeamSize: number;
  proLead: number;
  ciLower: number;
  ciUpper: number;
  significant: boolean;
  analysisPath: string;
};

type Inputs = {
  allTypes: DiffDatum[];
  binaryOnly: DiffDatum[];
  seasonDetails: typeof SEASON_DETAILS;
};

export function buildProsVsBotsRows({
  allTypes,
  binaryOnly,
  seasonDetails,
}: Inputs): ProsVsBotsRow[] {
  const seasons = [
    ...new Set([...binaryOnly, ...allTypes].map((datum) => datum.x)),
  ];
  const series = [
    { questionTypes: "All question types", data: allTypes },
    { questionTypes: "Binary only", data: binaryOnly },
  ] as const;

  return seasons.flatMap((season) => {
    const details = seasonDetails[season];
    if (details?.botTeamSize === undefined) {
      throw new Error(
        `Pros vs. Bots season "${season}" needs SEASON_DETAILS with a botTeamSize`
      );
    }
    const { botTeamSize } = details;

    return series.flatMap(({ questionTypes, data }) => {
      const datum = data.find((candidate) => candidate.x === season);
      if (!datum) return [];
      return [
        {
          season,
          questionTypes,
          botQuestions: details.botQuestions,
          questions: datum.questions,
          botTeamSize,
          proLead: datum.mean,
          ciLower: datum.lo,
          ciUpper: datum.hi,
          significant: datum.lo > 0 || datum.hi < 0,
          analysisPath: `/notebooks/${details.analysisPostId}/`,
        },
      ];
    });
  });
}

export const PROS_VS_BOTS_ROWS = buildProsVsBotsRows({
  allTypes: ALL_TYPES,
  binaryOnly: BINARY_ONLY_EXAMPLE,
  seasonDetails: SEASON_DETAILS,
});

export type SeasonSummaryRow = {
  season: string;
  botQuestions: number;
  /** All question types when the season had them, else binary only; null without Pros. */
  proComparison: ProsVsBotsRow | null;
  analysisPath: string;
};

export function buildSeasonSummaryRows(
  seasonDetails: typeof SEASON_DETAILS,
  prosVsBotsRows: ProsVsBotsRow[]
): SeasonSummaryRow[] {
  return Object.entries(seasonDetails).map(([season, details]) => {
    const seasonRows = prosVsBotsRows.filter((row) => row.season === season);
    return {
      season,
      botQuestions: details.botQuestions,
      proComparison:
        seasonRows.find((row) => row.questionTypes === "All question types") ??
        seasonRows[0] ??
        null,
      analysisPath: `/notebooks/${details.analysisPostId}/`,
    };
  });
}

export const SEASON_SUMMARY_ROWS = buildSeasonSummaryRows(
  SEASON_DETAILS,
  PROS_VS_BOTS_ROWS
);

const CSV_COLUMNS: [string, (row: ProsVsBotsRow, appUrl: string) => string][] =
  [
    ["season", (row) => row.season],
    ["question_types", (row) => row.questionTypes],
    ["bot_tournament_questions", (row) => String(row.botQuestions)],
    ["questions_compared", (row) => String(row.questions)],
    ["bot_team_size", (row) => String(row.botTeamSize)],
    ["pro_lead_avg_head_to_head_peer_score", (row) => String(row.proLead)],
    ["ci95_lower", (row) => String(row.ciLower)],
    ["ci95_upper", (row) => String(row.ciUpper)],
    ["significant_at_95", (row) => String(row.significant)],
    ["analysis_url", (row, appUrl) => `${appUrl}${row.analysisPath}`],
  ];

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function prosVsBotsCsv(rows: ProsVsBotsRow[], appUrl: string): string {
  const header = CSV_COLUMNS.map(([name]) => name).join(",");
  const lines = rows.map((row) =>
    CSV_COLUMNS.map(([, read]) => csvCell(read(row, appUrl))).join(",")
  );
  return [header, ...lines].join("\n") + "\n";
}
