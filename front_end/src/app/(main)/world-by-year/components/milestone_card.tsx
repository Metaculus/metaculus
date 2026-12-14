"use client";

import { useTranslations } from "next-intl";
import { CSSProperties, FC } from "react";

import cn from "@/utils/core/cn";

import { GLASS_CARD_CLASSNAME, KIND_COLOR } from "./theme";
import { AREA_TITLE_KEYS, WorldQuestion } from "../data/questions";

type FaceProps = {
  question: WorldQuestion;
  formatDate: (median: number) => string;
  className?: string;
};

// The three lines of a hero card: the area, the statement and the date.
export const MilestoneFace: FC<FaceProps> = ({
  question,
  formatDate,
  className,
}) => {
  const t = useTranslations();

  return (
    <span
      className={cn("relative z-[1] flex min-w-0 flex-1 flex-col", className)}
    >
      <span className="flex min-h-[22px] items-center text-[11px] font-medium leading-[1.3] tracking-[.01em] text-[var(--wby-t3)]">
        {t(AREA_TITLE_KEYS[question.area])}
      </span>
      <span className="mt-4 text-[15px] font-medium leading-[1.4] text-[var(--wby-fg)] [text-wrap:pretty]">
        {t(question.headlineKey)}
      </span>
      <span
        className="mt-auto pt-2.5 text-[11px] tabular-nums leading-normal"
        style={{ color: KIND_COLOR[question.kind] }}
      >
        {formatDate(question.median)}
      </span>
    </span>
  );
};

type Props = {
  question: WorldQuestion;
  formatDate: (median: number) => string;
  lit: boolean;
  style: CSSProperties;
  onJump: (question: WorldQuestion) => void;
  onLitChange: (lit: boolean) => void;
};

// A card that rests by the hero's band. It never changes; hovering or
// focusing it only makes it stand out from the others.
const MilestoneCard: FC<Props> = ({
  question,
  formatDate,
  lit,
  style,
  onJump,
  onLitChange,
}) => (
  <button
    type="button"
    style={style}
    onClick={() => onJump(question)}
    onPointerEnter={(event) => {
      if (event.pointerType === "mouse") onLitChange(true);
    }}
    onPointerLeave={() => onLitChange(false)}
    onFocus={() => onLitChange(true)}
    onBlur={() => onLitChange(false)}
    className={cn(
      GLASS_CARD_CLASSNAME,
      "absolute flex cursor-pointer flex-col text-left font-sans outline-none [transition:opacity_.2s_ease-out,border-color_.15s_ease] hover:border-[rgba(var(--wby-ink),.34)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wby-year)] motion-reduce:transition-none",
      lit && "border-[rgba(var(--wby-ink),.34)]"
    )}
  >
    <MilestoneFace question={question} formatDate={formatDate} />
  </button>
);

export default MilestoneCard;
