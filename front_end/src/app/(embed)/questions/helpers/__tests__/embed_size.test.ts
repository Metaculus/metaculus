import {
  GroupOfQuestionsGraphType,
  PostWithForecasts,
} from "@/types/post";
import { QuestionType } from "@/types/question";

import { getOgEmbedLayout } from "../embed_size";

const questionPost = (type: QuestionType) =>
  ({ question: { type } }) as unknown as PostWithForecasts;

const groupPost = (graphType: GroupOfQuestionsGraphType) =>
  ({
    group_of_questions: { graph_type: graphType, questions: [] },
  }) as unknown as PostWithForecasts;

describe("getOgEmbedLayout", () => {
  it("scales tall cards by height and widens them to fill the image", () => {
    for (const post of [
      questionPost(QuestionType.Binary),
      questionPost(QuestionType.Numeric),
      groupPost(GroupOfQuestionsGraphType.FanGraph),
    ]) {
      const layout = getOgEmbedLayout(post);

      expect(layout.scale).toBe(630 / 360);
      expect(layout.baseHeight).toBe(360);
      expect(layout.contentWidth).toBeCloseTo(1200 / (630 / 360));
      expect(layout.size).toEqual({
        width: layout.contentWidth,
        height: 360,
      });
    }
  });

  it("scales other cards by width", () => {
    for (const post of [
      questionPost(QuestionType.MultipleChoice),
      groupPost(GroupOfQuestionsGraphType.MultipleChoiceGraph),
      {} as PostWithForecasts,
    ]) {
      const layout = getOgEmbedLayout(post);

      expect(layout.scale).toBe(1200 / 550);
      expect(layout.contentWidth).toBe(550);
      expect(layout.baseHeight).toBe(270);
    }
  });
});
