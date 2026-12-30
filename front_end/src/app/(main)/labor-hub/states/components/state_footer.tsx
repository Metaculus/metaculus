import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { type ReactNode } from "react";

import SectionToggle from "@/components/ui/section_toggle";
import cn from "@/utils/core/cn";

import { SectionCard, SectionHeader } from "../../components/section";
import { FAQItem, MethodologyToggleBody } from "../../sections/methodology";
import { AWF_CONTACT_EMAIL, CENTER_FOR_CIVIC_FUTURES_URL } from "../constants";
import {
  AUTOCAST_EXTRA_FORECASTS,
  AUTOCAST_FORECASTS,
} from "../data/autocast_forecasts";
import { STATE_SHAPES } from "../data/state_shapes";
import { STATES, type StateConfig } from "../data/states";

const PRO_FORECASTERS_PATH = "/services/pro-forecasters/";
const TRACK_RECORD_PATH = "/questions/track-record/";

const internal = (href: string) => (chunks: ReactNode) => (
  <Link href={href}>{chunks}</Link>
);

const external = (href: string) => (chunks: ReactNode) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {chunks}
  </a>
);

/** The page's "About these forecasts" section: what the page is, how to read it and where to learn more. */
export async function StateMethodology({ state }: { state: StateConfig }) {
  const t = await getTranslations();
  const ccf = external(CENTER_FOR_CIVIC_FUTURES_URL);
  const metaculus = internal("/about/");
  const hasAutocast =
    Object.keys(AUTOCAST_FORECASTS[state.slug] ?? {}).length > 0 ||
    (AUTOCAST_EXTRA_FORECASTS[state.slug]?.length ?? 0) > 0;
  const toggles = [
    {
      title: t("laborHubStateAboutPage"),
      items: [
        {
          question: t("laborHubStateWhatQuestion"),
          answer: t.rich("laborHubStateWhatAnswer", {
            state: state.name,
            ccf,
            metaculus,
          }),
        },
        {
          question: t("laborHubStateUseQuestion"),
          answer: t("laborHubStateUseAnswer"),
        },
        {
          question: t("laborHubStateAiQuestion"),
          answer: t("laborHubStateAiAnswer"),
        },
        {
          question: t("laborHubStateContactQuestion"),
          answer: t.rich("laborHubStateContactAnswer", {
            email: (chunks) => (
              <a href={`mailto:${AWF_CONTACT_EMAIL}`}>{chunks}</a>
            ),
          }),
        },
      ],
    },
    {
      title: t("laborHubStateAboutForecasts"),
      items: [
        {
          question: t("laborHubStateMetaculusQuestion"),
          answer: t.rich("laborHubStateMetaculusAnswer", { metaculus }),
        },
        {
          question: t("laborHubStateWhoQuestion"),
          answer: t.rich("laborHubStateWhoAnswer", {
            link: internal(PRO_FORECASTERS_PATH),
          }),
        },
        {
          question: t("laborHubStateReadQuestion"),
          answer: t("laborHubStateReadAnswer"),
        },
        {
          question: t("laborHubStateFactorsQuestion"),
          answer: t("laborHubStateFactorsAnswer"),
        },
        {
          question: t("laborHubStateCountsQuestion"),
          answer: t("laborHubStateCountsAnswer"),
        },
        {
          question: t("laborHubStateProjectionQuestion"),
          answer: t("laborHubStateProjectionAnswer"),
        },
        ...(hasAutocast
          ? [
              {
                question: t("laborHubStateAutocastQuestion"),
                answer: t.rich("laborHubStateAutocastAnswer", {
                  state: state.name,
                  autocast: external("https://autocast.metaculus.com"),
                }),
              },
            ]
          : []),
      ],
    },
    {
      title: t("laborHubStateAboutScoring"),
      items: [
        {
          question: t("laborHubStateScoredQuestion"),
          answer: t("laborHubStateScoredAnswer"),
        },
        {
          question: t("laborHubStateAccuracyQuestion"),
          answer: t.rich("laborHubStateAccuracyAnswer", {
            link: internal(TRACK_RECORD_PATH),
          }),
        },
        {
          question: t("laborHubStateLearnQuestion"),
          answer: t.rich("laborHubStateLearnAnswer", {
            about: metaculus,
            pros: internal(PRO_FORECASTERS_PATH),
            track: internal(TRACK_RECORD_PATH),
            faq: internal("/faq/"),
            hub: internal("/labor-hub/"),
            ccf,
          }),
        },
      ],
    },
  ];

  return (
    <SectionCard id="about">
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
      <a
        href={CENTER_FOR_CIVIC_FUTURES_URL}
        target="_blank"
        rel="noopener noreferrer"
      >
        <Image
          src="/partners/center-for-civic-futures.svg"
          alt={t("laborHubStateCcfLogoAlt")}
          width={157}
          height={50}
          unoptimized
          className="h-[50px] w-auto dark:brightness-0 dark:invert"
        />
      </a>
      <p className="m-0 max-w-[46rem] text-sm text-blue-700 dark:text-blue-700-dark">
        {t("laborHubStateFunders")}
      </p>
    </footer>
  );
}
