import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import SectionToggle from "@/components/ui/section_toggle";
import cn from "@/utils/core/cn";

import { SectionCard, SectionHeader } from "../../components/section";
import { FAQItem, MethodologyToggleBody } from "../../sections/methodology";
import { STATE_SHAPES } from "../data/state_shapes";
import { STATES, type StateConfig } from "../data/states";

export async function StateMethodology() {
  const t = await getTranslations();
  const toggles = [
    {
      title: t("laborHubStateWhyTrust"),
      items: [
        {
          question: t("laborHubStateTrustWhoQuestion"),
          answer: t.rich("laborHubStateTrustWhoAnswer", {
            link: (chunks) => (
              <Link href="/services/pro-forecasters/">{chunks}</Link>
            ),
          }),
        },
        {
          question: t("laborHubStateTrustScoredQuestion"),
          answer: t("laborHubStateTrustScoredAnswer"),
        },
        {
          question: t("laborHubStateTrustLimitsQuestion"),
          answer: t("laborHubStateTrustLimitsAnswer"),
        },
      ],
    },
    {
      title: t("laborHubStateMethods"),
      items: [
        {
          question: t("laborHubStateMethodsNumberQuestion"),
          answer: t("laborHubStateMethodsNumberAnswer"),
        },
        {
          question: t("laborHubStateMethodsSourcesQuestion"),
          answer: t("laborHubStateMethodsSourcesAnswer"),
        },
      ],
    },
    {
      title: t("laborHubStateTrackRecord"),
      items: [
        {
          question: t("laborHubStateTrackRecordQuestion"),
          answer: t.rich("laborHubStateTrackRecordAnswer", {
            link: (chunks) => (
              <Link href="/questions/track-record/">{chunks}</Link>
            ),
          }),
        },
      ],
    },
  ];

  return (
    <SectionCard>
      <SectionHeader className="hidden sm:block">
        {t("laborHubStateMethodology")}
      </SectionHeader>
      <div className="-mx-5 -mb-5 sm:mx-0 sm:mb-0 sm:mt-6 sm:space-y-3">
        {toggles.map(({ title, items }) => (
          <SectionToggle
            key={title}
            title={title}
            variant="primary"
            hiddenUntilFound
            wrapperClassName="rounded-none sm:rounded"
          >
            <MethodologyToggleBody>
              {items.map(({ question, answer }) => (
                <FAQItem key={question} question={question}>
                  <p>{answer}</p>
                </FAQItem>
              ))}
            </MethodologyToggleBody>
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
  // Two columns on phones: an odd last card takes the whole row.
  const spanLast = others.length % 2 === 1;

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
            className={cn(
              "group relative block h-[120px] overflow-hidden rounded-md bg-gray-0 no-underline dark:bg-gray-0-dark sm:h-40",
              spanLast && "last:col-span-2 sm:last:col-span-1"
            )}
          >
            {/* The map runs to the card's edges and fades out under the name. */}
            <svg
              viewBox="0 0 220 160"
              preserveAspectRatio="xMidYMid slice"
              aria-hidden="true"
              className="absolute inset-0 size-full [-webkit-mask-image:linear-gradient(to_top,transparent_0,transparent_16%,black_52%)] [mask-image:linear-gradient(to_top,transparent_0,transparent_16%,black_52%)]"
            >
              <path
                d={shape.neighbors}
                strokeWidth={1}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className="fill-blue-400 stroke-gray-0 opacity-85 transition-opacity group-hover:opacity-55 dark:fill-blue-400-dark dark:stroke-gray-0-dark"
              />
              <path
                d={shape.state}
                strokeWidth={1}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className="fill-purple-600 stroke-gray-0 transition-colors group-hover:fill-purple-800 dark:fill-purple-600-dark dark:stroke-gray-0-dark dark:group-hover:fill-purple-800-dark"
              />
            </svg>
            <span className="absolute inset-x-2 bottom-2.5 text-center text-[15px] font-bold leading-tight tracking-tight text-blue-900 dark:text-blue-900-dark sm:bottom-3.5 sm:text-lg">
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
