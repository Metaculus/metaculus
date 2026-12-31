import { ALL_TYPES, BINARY_ONLY_EXAMPLE, SEASON_DETAILS } from "../config";
import {
  buildProsVsBotsRows,
  PROS_VS_BOTS_ROWS,
  prosVsBotsCsv,
  SEASON_SUMMARY_ROWS,
} from "../rows";

describe("buildProsVsBotsRows", () => {
  it("lists every chart value once, all question types before binary", () => {
    expect(PROS_VS_BOTS_ROWS).toHaveLength(
      ALL_TYPES.length + BINARY_ONLY_EXAMPLE.length
    );
    expect(
      PROS_VS_BOTS_ROWS.slice(0, 4).map(
        (row) => `${row.season} ${row.questionTypes}`
      )
    ).toEqual([
      "2024 Q3 Binary only",
      "2024 Q4 Binary only",
      "2025 Q1 All question types",
      "2025 Q1 Binary only",
    ]);
  });

  it("calls a result significant only when the interval excludes 0", () => {
    const significantBySeason = Object.fromEntries(
      PROS_VS_BOTS_ROWS.filter(
        (row) =>
          row.questionTypes === "All question types" ||
          row.season.startsWith("2024")
      ).map((row) => [row.season, row.significant])
    );

    expect(significantBySeason).toEqual({
      "2024 Q3": true,
      "2024 Q4": false,
      "2025 Q1": true,
      "2025 Q2": true,
      "2026 Spring": false,
      "2026 Summer": false,
    });
  });

  it("throws when a season has no details", () => {
    expect(() =>
      buildProsVsBotsRows({
        allTypes: [{ x: "2027 Spring", mean: 1, lo: 0, hi: 2, questions: 90 }],
        binaryOnly: [],
        seasonDetails: SEASON_DETAILS,
      })
    ).toThrow("2027 Spring");
  });

  it("throws when a charted season has no bot team size", () => {
    expect(() =>
      buildProsVsBotsRows({
        allTypes: [{ x: "2025 Fall", mean: 1, lo: 0, hi: 2, questions: 90 }],
        binaryOnly: [],
        seasonDetails: SEASON_DETAILS,
      })
    ).toThrow("botTeamSize");
  });
});

describe("SEASON_SUMMARY_ROWS", () => {
  it("has one row per season, preferring all question types over binary", () => {
    expect(
      SEASON_SUMMARY_ROWS.map((row) => [
        row.season,
        row.botQuestions,
        row.proComparison?.questionTypes ?? null,
        row.proComparison?.questions ?? null,
      ])
    ).toEqual([
      ["2024 Q3", 334, "Binary only", 113],
      ["2024 Q4", 411, "Binary only", 96],
      ["2025 Q1", 409, "All question types", 96],
      ["2025 Q2", 348, "All question types", 93],
      ["2025 Fall", 377, null, null],
      ["2026 Spring", 297, "All question types", 99],
      ["2026 Summer", 326, "All question types", 97],
    ]);
  });
});

describe("prosVsBotsCsv", () => {
  it("writes a header and one line per row with absolute analysis links", () => {
    const csv = prosVsBotsCsv(PROS_VS_BOTS_ROWS, "https://example.org");
    const lines = csv.trimEnd().split("\n");

    expect(lines).toHaveLength(PROS_VS_BOTS_ROWS.length + 1);
    expect(lines[0]).toBe(
      "season,question_types,bot_tournament_questions,questions_compared,bot_team_size,pro_lead_avg_head_to_head_peer_score,ci95_lower,ci95_upper,significant_at_95,analysis_url"
    );
    expect(lines.at(-1)).toBe(
      "2026 Summer,Binary only,326,46,10,1.2,-6.19,8.59,false,https://example.org/notebooks/46787/"
    );
  });

  it("quotes cells that contain commas or quotes", () => {
    const [row] = PROS_VS_BOTS_ROWS;
    if (!row) throw new Error("expected at least one row");

    const csv = prosVsBotsCsv(
      [{ ...row, season: 'Q3, "beta"' }],
      "https://example.org"
    );

    expect(csv.split("\n")[1]).toMatch(/^"Q3, ""beta""",/);
  });
});
