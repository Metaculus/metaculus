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
    if (!details) {
      throw new Error(`Pros vs. Bots season "${season}" has no SEASON_DETAILS`);
    }

    return series.flatMap(({ questionTypes, data }) => {
      const datum = data.find((candidate) => candidate.x === season);
      if (!datum) return [];
      return [
        {
          season,
          questionTypes,
          questions: datum.questions,
          botTeamSize: details.botTeamSize,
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

const CSV_COLUMNS: [string, (row: ProsVsBotsRow, appUrl: string) => string][] =
  [
    ["season", (row) => row.season],
    ["question_types", (row) => row.questionTypes],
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
