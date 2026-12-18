import { buildOverviewChart, OverviewChartData } from "./overview";
import { WorldQuestion } from "../data/questions";

export type WorldModel = {
  questions: WorldQuestion[];
  byId: Map<string, WorldQuestion>;
  overviewChart: OverviewChartData;
};

// Everything derived from the whole question list, built once per data load.
export const buildWorldModel = (questions: WorldQuestion[]): WorldModel => ({
  questions,
  byId: new Map(questions.map((question) => [question.id, question])),
  overviewChart: buildOverviewChart(questions),
});
