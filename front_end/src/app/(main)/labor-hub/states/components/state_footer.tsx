import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import SectionToggle from "@/components/ui/section_toggle";

import { CopyPlaceholder } from "./copy_placeholder";
import { SectionCard, SectionHeader } from "../../components/section";
import { STATE_SHAPES } from "../data/state_shapes";
import { STATES, type StateConfig } from "../data/states";

export async function StateMethodology() {
  const t = await getTranslations();
  const toggles = [
    t("laborHubStateWhyTrust"),
    t("laborHubStateMethods"),
    t("laborHubStateTrackRecord"),
  ];

  return (
    <SectionCard>
      <SectionHeader className="hidden sm:block">
        {t("laborHubStateMethodology")}
      </SectionHeader>
      <div className="-mx-5 -mb-5 sm:mx-0 sm:mb-0 sm:mt-6 sm:space-y-3">
        {toggles.map((title) => (
          <SectionToggle
            key={title}
            title={title}
            variant="primary"
            hiddenUntilFound
            wrapperClassName="rounded-none sm:rounded"
          >
            <div className="bg-gray-0 p-5 dark:bg-gray-0-dark">
              <CopyPlaceholder>
                {t("laborHubStatePlaceholderText")}
              </CopyPlaceholder>
            </div>
          </SectionToggle>
        ))}
      </div>
    </SectionCard>
  );
}

/** Links to the other state pages, in a fixed order. */
export async function OtherStates({ current }: { current: StateConfig }) {
  const t = await getTranslations();
  const others = STATES.filter((state) => state.slug !== current.slug);

  return (
    <nav
      aria-label={t("laborHubStateOtherStates")}
      className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5 print:hidden"
    >
      {others.map((state) => {
        const shape = STATE_SHAPES[state.slug];
        return (
          <Link
            key={state.slug}
            href={`/labor-hub/states/${state.slug}/`}
            className="group flex flex-col items-center justify-center gap-1.5 overflow-hidden rounded-md bg-gray-0 px-2 pb-3 pt-2 no-underline transition-colors hover:bg-blue-100 dark:bg-gray-0-dark dark:hover:bg-blue-100-dark sm:h-40 sm:gap-2"
          >
            <svg
              viewBox="0 0 200 120"
              aria-hidden="true"
              className="h-16 w-full sm:h-[100px]"
            >
              <path
                d={shape.neighbors}
                strokeWidth={1}
                strokeLinejoin="round"
                className="fill-blue-400 stroke-gray-0 opacity-50 transition-[opacity,stroke] group-hover:stroke-blue-100 group-hover:opacity-35 dark:fill-blue-400-dark dark:stroke-gray-0-dark dark:group-hover:stroke-blue-100-dark"
              />
              <path
                d={shape.state}
                strokeWidth={1}
                strokeLinejoin="round"
                className="fill-purple-600 stroke-gray-0 transition-[fill,stroke] group-hover:fill-purple-800 group-hover:stroke-blue-100 dark:fill-purple-600-dark dark:stroke-gray-0-dark dark:group-hover:fill-purple-800-dark dark:group-hover:stroke-blue-100-dark"
              />
            </svg>
            <span className="text-center text-[15px] font-bold leading-tight tracking-tight text-blue-900 dark:text-blue-900-dark sm:text-lg">
              {state.name}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

export async function StateCredits() {
  const t = await getTranslations();
  return (
    <footer className="grid items-center gap-4 border-t border-blue-400 pt-5 dark:border-blue-400-dark sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-7 sm:pt-7">
      <Image
        src="/partners/center-for-civic-futures.svg"
        alt={t("laborHubStateCcfLogoAlt")}
        width={157}
        height={50}
        unoptimized
        className="h-[50px] w-auto dark:brightness-0 dark:invert"
      />
      <p className="m-0 max-w-[46rem] text-sm text-blue-700 dark:text-blue-700-dark">
        {t("laborHubStateFunders")}
      </p>
    </footer>
  );
}
