import { YEAR_MAX } from "./forecast";
import {
  QuestionComment,
  QuestionDetails,
  WorldQuestion,
} from "../data/questions";

const COMMENT_LIMIT = 3;

// The middle 50% of forecasts, e.g. "2029–34" or "2041–2050+".
export const quartileRange = (question: WorldQuestion) => {
  const from = Math.floor(question.p25);
  const to = Math.floor(question.p75);
  if (from >= YEAR_MAX) return `${YEAR_MAX}+`;
  if (to > YEAR_MAX) return `${from}–${YEAR_MAX}+`;
  return from === to ? String(from) : `${from}–${String(to).slice(2)}`;
};

// The featured comment first, then the most voted.
export const topComments = (comments: QuestionComment[] = []) =>
  [...comments]
    .sort(
      (a, b) => Number(!!b.featured) - Number(!!a.featured) || b.votes - a.votes
    )
    .slice(0, COMMENT_LIMIT);

export const hasDetails = (
  details?: QuestionDetails
): details is QuestionDetails =>
  !!details &&
  !!(
    details.keyFactors?.length ||
    details.comments?.length ||
    details.resolutionCriteria ||
    details.background
  );
