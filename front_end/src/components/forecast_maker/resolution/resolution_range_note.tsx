"use client";
import { faCircleInfo } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { FC } from "react";

import Tooltip from "@/components/ui/tooltip";
import { Question, QuestionType } from "@/types/question";
import { formatResolution } from "@/utils/formatters/resolution";

type Props = {
  question: Pick<
    Question,
    | "type"
    | "scaling"
    | "actual_resolve_time"
    | "resolution_lower_bound"
    | "resolution_upper_bound"
  >;
};

/**
 * The ⓘ explaining range resolution, with a link to the scores FAQ
 */
export const ResolutionRangeInfo: FC<{ iconClassName?: string }> = ({
  iconClassName = "size-3.5 text-gray-500 hover:text-blue-800 dark:text-gray-500-dark dark:hover:text-blue-800-dark",
}) => {
  const t = useTranslations();
  return (
    <Tooltip
      as="span"
      showDelayMs={100}
      variant="light"
      className="align-baseline"
      tooltipClassName="!max-w-[280px] !p-3 text-sm"
      tooltipContent={t.rich("resolutionRangeTooltip", {
        link: (chunks) => (
          <Link href="/help/scores-faq/#range-resolution">{chunks}</Link>
        ),
      })}
    >
      <FontAwesomeIcon
        icon={faCircleInfo}
        aria-label={t("resolutionRangeInfoLabel")}
        className={iconClassName}
      />
    </Tooltip>
  );
};

/**
 * " (lower to upper ⓘ)" after a resolution scored as a range, or nothing
 */
const ResolutionRangeNote: FC<Props> = ({ question }) => {
  const t = useTranslations();
  const locale = useLocale();
  const { resolution_lower_bound: lower, resolution_upper_bound: upper } =
    question;
  if (!lower || !upper) return null;

  const formatBound = (bound: string) =>
    formatResolution({
      resolution: bound,
      questionType: question.type,
      locale,
      scaling: question.scaling,
      actual_resolve_time: question.actual_resolve_time ?? null,
    });
  let formattedLower = formatBound(lower);
  // dates end in " UTC": say it once, after the upper bound
  if (question.type === QuestionType.Date) {
    formattedLower = formattedLower.replace(/ UTC$/, "");
  }

  const bounds = t("resolutionRangeBounds", {
    lower: formattedLower,
    upper: formatBound(upper),
  });
  return (
    <span suppressHydrationWarning>
      ({bounds} <ResolutionRangeInfo />)
    </span>
  );
};

export default ResolutionRangeNote;
