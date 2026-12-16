import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import SectionToggle from "@/components/ui/section_toggle";

import { CopyPlaceholder } from "./copy_placeholder";
import { SectionCard, SectionHeader } from "../../components/section";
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
      className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5 print:hidden"
    >
      {others.map((state) => (
        <Link
          key={state.slug}
          href={`/labor-hub/states/${state.slug}/`}
          className="flex h-[84px] items-end rounded-md bg-gray-0 p-3.5 text-[19px] font-bold leading-tight tracking-tight text-blue-900 no-underline transition-colors hover:bg-blue-100 dark:bg-gray-0-dark dark:text-blue-900-dark dark:hover:bg-blue-100-dark sm:h-40 sm:p-5 sm:text-[26px]"
        >
          {state.name}
        </Link>
      ))}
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
