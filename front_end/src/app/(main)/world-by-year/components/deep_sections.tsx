"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { FC, PropsWithChildren } from "react";

import CommentItem from "./comment_item";
import { OpenIcon } from "./icons";
import KeyFactorRow from "./key_factor_row";
import { useWorldFormatters } from "./use_world_formatters";
import { QuestionDetails, WorldQuestion } from "../data/questions";
import { topComments } from "../helpers/dive_deeper";

const Section: FC<PropsWithChildren<{ title: string; count?: string }>> = ({
  title,
  count,
  children,
}) => (
  <section>
    <h4 className="m-0 mb-3 flex items-baseline gap-2 text-[15px] font-medium leading-[1.45] text-[var(--wby-fg)]">
      {title}
      {count && (
        <span className="text-[12px] font-normal tabular-nums text-[var(--wby-muted)]">
          {count}
        </span>
      )}
    </h4>
    {children}
  </section>
);

type Props = {
  question: WorldQuestion;
  details: QuestionDetails;
};

// The question's own sections in the question page's order, each only when
// the question has that content.
const DeepSections: FC<Props> = ({ question, details }) => {
  const t = useTranslations();
  const { formatDate, formatCount } = useWorldFormatters();
  const {
    keyFactors = [],
    commentCount = 0,
    resolutionCriteria,
    finePrint,
    openedAt,
    closesAt,
    background,
  } = details;
  const comments = topComments(details.comments);
  const dates =
    openedAt != null && closesAt != null
      ? [
          { label: t("opened"), value: formatDate(openedAt) },
          { label: t("closes"), value: formatDate(closesAt) },
        ]
      : [];

  return (
    <div className="mt-10 flex flex-col gap-10 text-[14px] max-[720px]:mt-8 max-[720px]:gap-8">
      {keyFactors.length > 0 && (
        <Section title={t("keyFactors")} count={formatCount(keyFactors.length)}>
          <ul className="m-0 list-none p-0">
            {keyFactors.map((factor) => (
              <KeyFactorRow key={factor.text} factor={factor} />
            ))}
          </ul>
        </Section>
      )}
      {comments.length > 0 && (
        <Section
          title={t("comments")}
          count={commentCount > 0 ? formatCount(commentCount) : undefined}
        >
          <ul className="m-0 list-none p-0">
            {comments.map((comment) => (
              <CommentItem
                key={`${comment.author}-${comment.postedAt}`}
                comment={comment}
              />
            ))}
          </ul>
          {commentCount > 0 && (
            <Link
              href={
                question.metaculusId
                  ? `/questions/${question.metaculusId}/`
                  : "/questions/"
              }
              target="_blank"
              rel="noopener"
              className="mt-2.5 inline-flex items-center gap-1.5 text-[13px] font-medium leading-[1.45] text-[var(--wby-t1)] no-underline underline-offset-[.2em] hover:text-[var(--wby-fg)] hover:underline"
            >
              {t("worldByYearAllComments", { count: commentCount })}
              <OpenIcon className="size-[11px]" />
            </Link>
          )}
        </Section>
      )}
      {resolutionCriteria && (
        <Section title={t("resolutionCriteria")}>
          <p className="m-0 text-[14.5px] leading-[1.55] text-[var(--wby-t1)]">
            {resolutionCriteria}
          </p>
          {finePrint && (
            <p className="m-0 mt-2.5 text-[13px] leading-[1.55] text-[var(--wby-t3)]">
              <b className="mb-0.5 block text-[12px] font-medium text-[var(--wby-muted)]">
                {t("finePrint")}
              </b>
              {finePrint}
            </p>
          )}
          {dates.length > 0 && (
            <div className="mt-3 flex gap-6 text-[12.5px] leading-[1.45] text-[var(--wby-t3)]">
              {dates.map(({ label, value }) => (
                <span key={label}>
                  {label}{" "}
                  <b className="font-medium tabular-nums text-[var(--wby-t1)]">
                    {value}
                  </b>
                </span>
              ))}
            </div>
          )}
        </Section>
      )}
      {background && (
        <Section title={t("backgroundInfo")}>
          <p className="m-0 text-[14.5px] leading-[1.6] text-[var(--wby-t1)]">
            {background}
          </p>
        </Section>
      )}
    </div>
  );
};

export default DeepSections;
