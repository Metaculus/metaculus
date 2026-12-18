"use client";

import { useTranslations } from "next-intl";
import { FC } from "react";

import { VoteUpIcon } from "./icons";
import { useWorldFormatters } from "./use_world_formatters";
import { QuestionComment } from "../data/questions";

const CommentItem: FC<{ comment: QuestionComment }> = ({ comment }) => {
  const t = useTranslations();
  const { formatAge, formatCount } = useWorldFormatters();

  return (
    <li className="flex flex-col gap-[7px] border-t border-[var(--wby-line)] py-3.5 first:border-t-0 first:pt-0.5">
      <div className="flex items-baseline gap-2 text-[12.5px] leading-[1.45] text-[var(--wby-muted)]">
        <span className="font-semibold text-[var(--wby-fg)]">
          {comment.author}
        </span>
        <span>{formatAge(comment.postedAt)}</span>
        {comment.featured && (
          <span className="rounded border border-[var(--wby-line2)] px-[5px] text-[10px] font-semibold uppercase tracking-[.06em] text-[var(--wby-fg)]">
            {t("featured")}
          </span>
        )}
      </div>
      <p className="m-0 text-[14.5px] leading-[1.55] text-[var(--wby-t1)]">
        {comment.text}
      </p>
      <div className="flex items-center gap-1 text-[12px] font-semibold tabular-nums leading-[1.45] text-[var(--wby-t2)]">
        <VoteUpIcon className="size-[9px]" />
        {formatCount(comment.votes)}
      </div>
    </li>
  );
};

export default CommentItem;
