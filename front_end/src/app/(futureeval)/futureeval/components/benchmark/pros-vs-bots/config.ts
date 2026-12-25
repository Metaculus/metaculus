/** `questions` is how many questions both the Pro team and the bot team answered. */
export type DiffDatum = {
  x: string;
  mean: number;
  lo: number;
  hi: number;
  questions: number;
};

export const BINARY_ONLY_EXAMPLE: DiffDatum[] = [
  { x: "2024 Q3", mean: 11.3, lo: 0.7, hi: 21.8, questions: 113 },
  { x: "2024 Q4", mean: 8.9, lo: -1.0, hi: 18.8, questions: 96 },
  { x: "2025 Q1", mean: 9.81, lo: -2.25, hi: 21.87, questions: 48 },
  { x: "2025 Q2", mean: 14.84, lo: 2.47, hi: 27.2, questions: 55 },
  { x: "2026 Spring", mean: 2.51, lo: -1.33, hi: 6.35, questions: 63 },
  { x: "2026 Summer", mean: 1.2, lo: -6.19, hi: 8.59, questions: 46 },
];

export const ALL_TYPES: DiffDatum[] = [
  { x: "2025 Q1", mean: 17.7, lo: 7.0, hi: 28.3, questions: 96 },
  { x: "2025 Q2", mean: 20.03, lo: 11.41, hi: 28.63, questions: 93 },
  { x: "2026 Spring", mean: 1.25, lo: -2.37, hi: 4.87, questions: 99 },
  { x: "2026 Summer", mean: 0.26, lo: -5.96, hi: 6.47, questions: 97 },
];

export type SeasonDetails = {
  /** Resolved, non-annulled questions across the whole bot tournament. */
  botQuestions: number;
  analysisPostId: number;
  /** Only seasons with a Pros vs. Bots comparison have a bot team. */
  botTeamSize?: number;
};

/**
 * Every completed bot tournament season, oldest first, keyed like `DiffDatum.x`.
 * The 2024 bot "teams" were smaller than the later top-10 teams.
 */
export const SEASON_DETAILS: Record<string, SeasonDetails> = {
  "2024 Q3": { botQuestions: 334, botTeamSize: 9, analysisPostId: 28784 },
  "2024 Q4": { botQuestions: 411, botTeamSize: 1, analysisPostId: 35291 },
  "2025 Q1": { botQuestions: 409, botTeamSize: 10, analysisPostId: 38673 },
  "2025 Q2": { botQuestions: 348, botTeamSize: 10, analysisPostId: 40456 },
  "2025 Fall": { botQuestions: 377, analysisPostId: 43469 },
  "2026 Spring": { botQuestions: 297, botTeamSize: 10, analysisPostId: 45373 },
  "2026 Summer": { botQuestions: 326, botTeamSize: 10, analysisPostId: 46787 },
};

export const MINIBENCH_SCORED_QUESTIONS = {
  count: 1910,
  period: "Aug 2025 – Nov 2026",
};
