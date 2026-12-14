"use client";

import { useTranslations } from "next-intl";
import { MouseEvent, useEffect, useRef } from "react";

import cn from "@/utils/core/cn";

import { LongArrowIcon } from "../components/icons";
import SectionStrip from "../components/section_strip";
import { WORLD_BY_YEAR_THEME_CLASSNAME } from "../components/theme";
import { useWorldData } from "../components/world_data_provider";
import { AREA_ORDER } from "../data/area_sections";
import { AREA_TITLE_KEYS, WorldArea } from "../data/questions";

const STRIPS_IN_VIEW_SHARE = 0.35;

// Five across needs about 1260px for the longest section name at full size;
// narrower, the row is two cards over three.
const listClassName =
  "m-0 grid list-none grid-cols-5 gap-3 p-0 max-[1259px]:grid-cols-6 max-[720px]:gap-2";

const cardClassName =
  "group relative flex h-40 min-w-0 flex-col justify-between gap-3 rounded-lg border border-[var(--wby-line)] bg-[var(--wby-ground-card)] p-4 text-[var(--wby-fg)] no-underline outline-none [-webkit-tap-highlight-color:transparent] [transition:border-color_.15s_ease,box-shadow_.15s_ease,background-color_.15s_ease,transform_.12s_cubic-bezier(.23,1,.32,1)] hover:border-[var(--wby-line2)] hover:shadow-[0_6px_18px_rgba(44,73,105,.1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wby-year)] active:scale-[.98] active:border-[var(--wby-line2)] active:bg-[color-mix(in_srgb,var(--wby-ground-card)_93%,rgb(var(--wby-ink)))] active:shadow-none motion-reduce:transition-none motion-reduce:active:scale-100 dark:hover:shadow-[0_6px_18px_rgba(0,0,0,.22)] dark:active:shadow-none max-[720px]:h-auto max-[720px]:min-h-24 max-[720px]:p-3";

export function SectionNavSection() {
  const t = useTranslations();
  const { questions } = useWorldData();
  const listRef = useRef<HTMLUListElement>(null);

  // An area without forecasts has no section to go to.
  const areas = AREA_ORDER.map((area) => ({
    area,
    count: questions.filter((question) => question.area === area).length,
  })).filter(({ count }) => count > 0);

  useEffect(() => {
    const list = listRef.current;
    if (
      !list ||
      !("IntersectionObserver" in window) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    list.classList.add("wby-strips-armed");
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        list.classList.add("wby-strips-play");
        observer.disconnect();
      },
      { threshold: STRIPS_IN_VIEW_SHARE }
    );
    observer.observe(list);
    return () => {
      observer.disconnect();
      list.classList.remove("wby-strips-armed", "wby-strips-play");
    };
  }, []);

  // Without this the link's fragment makes the same jump, unanimated.
  const jumpTo = (event: MouseEvent<HTMLAnchorElement>, area: WorldArea) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const section = document.getElementById(`wby-${area}`);
    if (!section) return;
    event.preventDefault();
    section.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
    section.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  };

  if (!areas.length) return null;

  return (
    <section
      className={cn(
        WORLD_BY_YEAR_THEME_CLASSNAME,
        "border-t border-[var(--wby-line)] bg-[var(--wby-ground)] py-16 font-sans max-[720px]:py-10"
      )}
    >
      <nav
        aria-label={t("worldByYearSectionNavLabel")}
        className="mx-auto w-full max-w-[1280px] px-[var(--wby-pad)]"
      >
        <ul ref={listRef} className={listClassName}>
          {areas.map(({ area, count }, i) => (
            <li
              key={area}
              className={
                i < 2 ? "max-[1259px]:col-span-3" : "max-[1259px]:col-span-2"
              }
            >
              <a
                href={`#wby-${area}`}
                onClick={(event) => jumpTo(event, area)}
                className={cardClassName}
              >
                <span className="grid min-w-0 gap-[5px] pr-[22px] max-[720px]:gap-[3px] max-[720px]:pr-0">
                  <span className="whitespace-nowrap text-[26px] font-medium leading-[1.1] tracking-[-0.015em] max-[720px]:text-[20px]">
                    {t(AREA_TITLE_KEYS[area])}
                  </span>
                  <span className="whitespace-nowrap text-[12.5px] tabular-nums leading-[1.4] text-[var(--wby-t3)] max-[720px]:text-[11.5px]">
                    {t("worldByYearSectionNavCount", { count })}
                  </span>
                </span>
                <SectionStrip area={area} />
                <LongArrowIcon
                  direction="right"
                  className="absolute right-4 top-5 size-3.5 rotate-90 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none max-[720px]:hidden"
                />
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </section>
  );
}
