import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import "./world_by_year.css";
import { DiveDeeperProvider } from "./components/dive_deeper";
import PointerFocusMode from "./components/pointer_focus_mode";
import { QuestionJumpProvider } from "./components/question_jump_provider";
import { WORLD_BY_YEAR_THEME_CLASSNAME } from "./components/theme";
import TopBar from "./components/top_bar";
import { WorldDataProvider } from "./components/world_data_provider";
import { CURATED_QUESTIONS } from "./data/questions";
import { SAMPLE_FORECASTS } from "./data/sample_forecasts";
import { countOverviewPairs, PAIRS_IN_COPY } from "./helpers/overview";
import { buildWorldQuestions } from "./helpers/world_questions";
import { AreaSection } from "./sections/area";
import { FooterSection } from "./sections/footer";
import { HeroSection } from "./sections/hero";
import { OverviewSection } from "./sections/overview";
import { SectionNavSection } from "./sections/section_nav";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t("worldByYearMetaTitle") };
}

export default async function WorldByYearPage() {
  const questions = buildWorldQuestions(CURATED_QUESTIONS, SAMPLE_FORECASTS);

  if (!questions.length) {
    const t = await getTranslations();
    return (
      <main className={WORLD_BY_YEAR_THEME_CLASSNAME}>
        <p className="mx-auto max-w-[1280px] px-[var(--wby-pad)] py-24 font-sans text-[var(--wby-fg)]">
          {t("worldByYearNoForecasts")}
        </p>
      </main>
    );
  }

  const pairCount = countOverviewPairs(questions);
  if (pairCount !== PAIRS_IN_COPY) {
    console.warn(
      `World by Year: the overview copy names ${PAIRS_IN_COPY} pairs, but ${pairCount} are on the page.`
    );
  }

  return (
    <main>
      <WorldDataProvider questions={questions}>
        <QuestionJumpProvider>
          <DiveDeeperProvider>
            <HeroSection />
            <OverviewSection />
            <SectionNavSection />
            <AreaSection area="sci" />
            <AreaSection area="prog" />
            <AreaSection area="work" />
            <AreaSection area="robo" />
            <AreaSection area="media" />
            <FooterSection />
            <TopBar />
            <PointerFocusMode />
          </DiveDeeperProvider>
        </QuestionJumpProvider>
      </WorldDataProvider>
    </main>
  );
}
