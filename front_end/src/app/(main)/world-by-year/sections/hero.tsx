"use client";

import { useTranslations } from "next-intl";
import { useRef } from "react";

import cn from "@/utils/core/cn";

import HeroPages from "../components/hero_pages";
import HeroTimeline from "../components/hero_timeline";
import { useQuestionJump } from "../components/question_jump_provider";
import { WORLD_BY_YEAR_THEME_CLASSNAME } from "../components/theme";

// The hero changes to its phone layout where the rest of the page does, at
// 720px and narrower. These three classes are the whole switch: only the
// desktop hero fills the screen, and each layout hides on the other side.
const FILL_ON_DESKTOP_CLASSNAME =
  "min-[721px]:min-h-[calc(100svh-var(--top-chrome-height,3rem))]";
const DESKTOP_ONLY_CLASSNAME = "max-[720px]:hidden";
const PHONE_ONLY_CLASSNAME = "min-[721px]:hidden";

export function HeroSection() {
  const t = useTranslations();
  const heroRef = useRef<HTMLElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const { jumpToQuestion } = useQuestionJump();

  return (
    <section
      ref={heroRef}
      className={cn(
        WORLD_BY_YEAR_THEME_CLASSNAME,
        "relative flex flex-col overflow-hidden bg-[var(--wby-bg)] font-sans text-[14px] text-[var(--wby-fg3)]",
        FILL_ON_DESKTOP_CLASSNAME
      )}
    >
      <div
        ref={headRef}
        className="mx-auto w-full max-w-[1280px] px-[var(--wby-pad)] pt-[76px]"
      >
        <h1 className="m-0 font-sans text-[clamp(40px,5.2vw,68px)] font-normal leading-[1.04] tracking-[-0.02em] text-[var(--wby-fg)]">
          {t("worldByYearHeadline")}
        </h1>
      </div>
      <div className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col justify-center px-[var(--wby-pad)] pb-9 pt-6">
        <HeroTimeline
          heroRef={heroRef}
          headRef={headRef}
          onJump={jumpToQuestion}
          className={DESKTOP_ONLY_CLASSNAME}
        />
        <HeroPages onJump={jumpToQuestion} className={PHONE_ONLY_CLASSNAME} />
      </div>
    </section>
  );
}
