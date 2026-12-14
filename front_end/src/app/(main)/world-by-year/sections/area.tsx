"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import cn from "@/utils/core/cn";

import AreaNarrative from "../components/area_narrative";
import AreaStrip from "../components/area_strip";
import AuroraCanvas from "../components/aurora_canvas";
import { useDiveDeeper } from "../components/dive_deeper";
import ForecastCard from "../components/forecast_card";
import { LongArrowIcon } from "../components/icons";
import {
  JumpTarget,
  useQuestionJump,
} from "../components/question_jump_provider";
import StatementDeck from "../components/statement_deck";
import StatementSwipeDeck from "../components/statement_swipe_deck";
import SwimlaneChart from "../components/swimlane_chart";
import {
  AREA_GLASS_CLASSNAME,
  AREA_GLASS_VEIL_CLASSNAME,
  WORLD_BY_YEAR_THEME_CLASSNAME,
} from "../components/theme";
import { useWorldData } from "../components/world_data_provider";
import {
  AREA_ORDER,
  AREA_PALETTES,
  AREA_SECTIONS,
} from "../data/area_sections";
import { AREA_TITLE_KEYS, WorldArea } from "../data/questions";
import {
  earliestQuestions,
  lanesFor,
  periodsFor,
  statementsFor,
} from "../helpers/area_section";
import { sectionAurora } from "../helpers/aurora_effect";
import { drawGlass } from "../helpers/glass";

export function AreaSection({ area }: { area: WorldArea }) {
  const t = useTranslations();
  const locale = useLocale();
  const openDiveDeeper = useDiveDeeper();
  const { questions } = useWorldData();
  const { jumpTarget } = useQuestionJump();
  const copy = AREA_SECTIONS[area];
  const title = t(AREA_TITLE_KEYS[area]);
  const palette = AREA_PALETTES[area];

  const headRef = useRef<HTMLHeadingElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const glassRef = useRef<HTMLCanvasElement>(null);
  const bandRef = useRef<HTMLCanvasElement | null>(null);
  const paintCardsRef = useRef<(() => void) | null>(null);
  const pauseRef = useRef(false);

  // The deck, the lanes, the phone's cards and strip and the jump from the
  // hero all step through the lanes in the order they are shown.
  const lanes = useMemo(
    () => lanesFor(statementsFor(questions, area)),
    [questions, area]
  );
  const statements = useMemo(() => lanes.map((lane) => lane.question), [lanes]);
  const periods = useMemo(
    () => periodsFor(questions, area, copy),
    [questions, area, copy]
  );
  const cards = useMemo(
    () => earliestQuestions(questions, area),
    [questions, area]
  );
  const auroraConfig = useMemo(
    () => sectionAurora(palette, AREA_ORDER.indexOf(area)),
    [palette, area]
  );

  const [activeIndex, setActiveIndex] = useState(0);

  const select = (index: number) =>
    setActiveIndex(Math.max(0, Math.min(statements.length - 1, index)));

  const jumpIndex =
    jumpTarget?.area === area
      ? statements.findIndex((q) => q.id === jumpTarget.questionId)
      : -1;
  // A jump from the hero is taken up while rendering, so the card is never
  // painted on the lane it is leaving.
  const [seenJump, setSeenJump] = useState<JumpTarget | null>(null);
  if (jumpTarget !== seenJump) {
    setSeenJump(jumpTarget);
    if (jumpIndex >= 0) setActiveIndex(jumpIndex);
  }

  useEffect(() => {
    if (!jumpTarget || jumpIndex < 0) return;
    sectionRef.current?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
    headRef.current?.focus({ preventScroll: true });
  }, [jumpTarget, jumpIndex]);

  // Each band frame repaints the glass of the desktop box and of the phone's
  // cards; whichever of the two is not shown has no size and is skipped.
  const paintGlass = useCallback((band: HTMLCanvasElement) => {
    bandRef.current = band;
    if (boxRef.current && glassRef.current) {
      drawGlass(band, boxRef.current, glassRef.current);
    }
    paintCardsRef.current?.();
  }, []);
  const onDrawRef = useRef(paintGlass);

  const diveDeeperAll = t("worldByYearDiveDeeperAll", {
    count: statements.length,
    area: title.toLocaleLowerCase(locale),
  });
  const openQuestion = useCallback(
    (questionId: string) => openDiveDeeper({ area, questionId }),
    [openDiveDeeper, area]
  );

  if (!statements.length) return null;

  return (
    <section
      ref={sectionRef}
      id={`wby-${area}`}
      data-wby-section={area}
      className={cn(
        WORLD_BY_YEAR_THEME_CLASSNAME,
        "scroll-mt-[calc(var(--top-chrome-height,3rem)+3rem)] overflow-x-clip bg-[var(--wby-bg)] font-sans text-[14px] text-[var(--wby-fg3)]"
      )}
    >
      <div className="mx-auto w-full max-w-[1280px] px-[var(--wby-pad)]">
        <div className="relative border-b border-[var(--wby-line)] pb-12 pt-11">
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-[-200px] z-0 h-[760px] w-screen -translate-x-1/2 [clip-path:inset(200px_0_0_0)]"
          >
            <AuroraCanvas
              config={auroraConfig}
              headRef={headRef}
              pauseRef={pauseRef}
              onDrawRef={onDrawRef}
              className="absolute inset-0 size-full"
            />
          </div>

          <div className="relative z-[2] mb-16 max-[720px]:mb-10">
            <div className="flex items-center gap-4 max-[720px]:flex-nowrap max-[720px]:justify-between max-[720px]:gap-2.5">
              <h2
                ref={headRef}
                tabIndex={-1}
                className="m-0 text-[clamp(26px,2.6vw,34px)] font-normal leading-[1.1] tracking-[-0.005em] text-[var(--wby-fg)] outline-none [text-shadow:0_1px_3px_color-mix(in_srgb,var(--wby-bg)_28%,transparent)] max-[720px]:min-w-0 max-[720px]:whitespace-nowrap max-[720px]:text-[24px]"
              >
                {title}
              </h2>
              <div className="hidden flex-none max-[720px]:flex">
                <button
                  type="button"
                  aria-label={diveDeeperAll}
                  onClick={() => openDiveDeeper({ area })}
                  className="inline-flex cursor-pointer items-center gap-[3px] whitespace-nowrap rounded-full border border-[rgba(var(--wby-ink),.22)] bg-[var(--wby-card)] px-[9px] py-[5px] text-[12px] font-medium text-[var(--wby-t1)] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wby-year)]"
                >
                  {t("worldByYearDiveDeeper")}
                  <LongArrowIcon direction="right" className="ml-0.5 size-3" />
                </button>
              </div>
            </div>

            <div
              ref={boxRef}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") pauseRef.current = true;
              }}
              onPointerLeave={() => {
                pauseRef.current = false;
              }}
              style={
                {
                  "--wby-p0": palette[0].join(","),
                  "--wby-p1": palette[1].join(","),
                } as CSSProperties
              }
              className={cn(
                AREA_GLASS_CLASSNAME,
                "mt-8 grid grid-cols-[minmax(0,.78fr)_minmax(0,1.22fr)] rounded-[20px] max-[1100px]:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] max-[720px]:hidden"
              )}
            >
              <canvas
                ref={glassRef}
                aria-hidden
                className="pointer-events-none absolute inset-0 z-0 size-full"
              />
              <div aria-hidden className={AREA_GLASS_VEIL_CLASSNAME} />
              <StatementDeck
                statements={statements}
                activeIndex={activeIndex}
                areaTitle={title}
                onOpen={openQuestion}
              />
              <SwimlaneChart
                lanes={lanes}
                activeIndex={activeIndex}
                onSelect={select}
                onOpen={openQuestion}
              />
            </div>

            {/* Phones get the statements as a deck of cards to swipe, and
                the lanes as a strip under it. */}
            <StatementSwipeDeck
              statements={statements}
              activeIndex={activeIndex}
              onActiveChange={setActiveIndex}
              areaTitle={title}
              palette={palette}
              onOpen={openQuestion}
              bandRef={bandRef}
              paintGlassRef={paintCardsRef}
              className="hidden max-[720px]:flex"
            />
            <div className="relative hidden px-1 pt-1 max-[720px]:block">
              <AreaStrip lanes={lanes} activeIndex={activeIndex} />
            </div>
          </div>

          <div className="relative z-[1] -mt-2 flex flex-wrap gap-x-14 gap-y-7 pb-12 pt-14">
            <AreaNarrative periods={periods} />
            <div className="flex min-w-[min(280px,100%)] flex-[1_1_340px] flex-col gap-6">
              {cards.map((question) => {
                const questionCopy = copy.questions[question.id];
                return questionCopy ? (
                  <ForecastCard
                    key={question.id}
                    question={question}
                    copy={questionCopy}
                    onOpen={() => openQuestion(question.id)}
                  />
                ) : null;
              })}
              <button
                type="button"
                onClick={() => openDiveDeeper({ area })}
                className="mt-1 inline-flex cursor-pointer items-center gap-1 self-start whitespace-nowrap rounded-full border border-[var(--wby-line2)] bg-transparent px-3 py-[7px] text-[13px] font-medium text-[var(--wby-t1)] outline-none transition-colors duration-150 hover:bg-[var(--wby-card)] hover:text-[var(--wby-fg)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wby-year)]"
              >
                {diveDeeperAll}
                <LongArrowIcon direction="right" className="size-[13px]" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
