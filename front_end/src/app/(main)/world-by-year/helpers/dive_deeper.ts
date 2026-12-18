import { isOpenEnded } from "./area_section";
import { todayToTheDay, YEAR_MAX, yearRange } from "./forecast";
import {
  QuestionComment,
  QuestionDetails,
  WorldQuestion,
} from "../data/questions";

const COMMENT_LIMIT = 3;

// The years the area card gives as "as early as" and "as late as", e.g.
// "2029–34", "2031", "2041–2050+" or "2052+".
export const forecastRange = (question: WorldQuestion) => {
  const from = Math.max(Math.floor(question.p10), Math.floor(todayToTheDay()));
  if (isOpenEnded(question.p90)) {
    return from >= YEAR_MAX ? `${from}+` : `${from}–${YEAR_MAX}+`;
  }
  return yearRange(from, Math.max(from, Math.floor(question.p90)));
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
