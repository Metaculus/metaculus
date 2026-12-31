import Link from "next/link";
import { getTranslations } from "next-intl/server";

import cn from "@/utils/core/cn";

import { SectionCard, SectionHeader } from "../../components/section";
import { formatSignedPercent } from "../../jobs/helpers/format";
import {
  AUTOCAST_EXTRA_FORECASTS,
  type AutocastForecast,
} from "../data/autocast_forecasts";
import { type StateConfig } from "../data/states";

const AUTOCAST_HOME = "https://autocast.metaculus.com";

const PILL =
  "inline-flex h-8 max-w-full items-center gap-2 whitespace-nowrap rounded-full border border-blue-400 px-3 text-[13px] leading-none text-blue-800 no-underline hover:border-blue-600 hover:bg-blue-100 dark:border-blue-400-dark dark:text-blue-800-dark dark:hover:border-blue-600-dark dark:hover:bg-blue-100-dark";

function aiValue(forecast: AutocastForecast) {
  return forecast.type === "probability"
    ? `${Math.round(forecast.probability)}%`
    : formatSignedPercent(forecast.median);
}

/** The Pros' reasoning and the question itself, as the first pills of the card's foot. */
export async function ProReasoningPill({ url }: { url: string }) {
  const t = await getTranslations();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link
        href={`${url}#comments`}
        className={cn(PILL, "overflow-hidden pl-0")}
      >
        <span className="inline-flex flex-none items-center self-stretch bg-blue-200 pl-[11px] pr-2 text-[11px] font-bold tracking-[0.02em] text-blue-800 dark:bg-blue-200-dark dark:text-blue-800-dark">
          {t("laborHubStateProForecasters")}
        </span>
        <span className="min-w-0 truncate">{t("laborHubStateReasoning")}</span>
        <span
          aria-hidden="true"
          className="flex-none text-blue-600 dark:text-blue-600-dark"
        >
          →
        </span>
      </Link>
      <Link href={url} className={PILL}>
        <span className="min-w-0 truncate">
          {t("laborHubStateFullQuestion")}
        </span>
        <span
          aria-hidden="true"
          className="flex-none text-blue-600 dark:text-blue-600-dark"
        >
          →
        </span>
      </Link>
    </div>
  );
}

/** Autocast's forecasts for this card under one heading, a pill each. */
export async function AiForecastPills({
  forecasts,
}: {
  forecasts: AutocastForecast[];
}) {
  const t = await getTranslations();
  if (!forecasts.length) return null;

  return (
    <div className="mt-1 flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className="m-0 text-xs font-semibold uppercase tracking-[0.08em] text-blue-700 dark:text-blue-700-dark">
          {t("laborHubStateAiForecasts")}
        </h3>
        <span className="text-xs text-gray-500 dark:text-gray-500-dark">
          {t.rich("laborHubStateByAutocast", {
            link: (chunks) => (
              <a
                href={AUTOCAST_HOME}
                target="_blank"
                rel="noopener noreferrer"
                className="text-inherit underline decoration-gray-300 underline-offset-2 hover:text-blue-800 hover:decoration-current dark:decoration-gray-300-dark dark:hover:text-blue-800-dark"
              >
                {chunks}
              </a>
            ),
          })}
        </span>
      </div>
      <ul className="m-0 flex list-none flex-wrap items-center gap-2 p-0">
        {forecasts.map((forecast) => (
          <li key={forecast.url} className="flex min-w-0 max-w-full">
            <a
              href={forecast.url}
              target="_blank"
              rel="noopener noreferrer"
              title={[
                `${forecast.label}: ${aiValue(forecast)}`,
                forecast.type === "percentChange" &&
                forecast.lower != null &&
                forecast.upper != null
                  ? t("laborHubStateRange", {
                      lower: formatSignedPercent(forecast.lower),
                      upper: formatSignedPercent(forecast.upper),
                    })
                  : null,
              ]
                .filter(Boolean)
                .join(" ")}
              className={PILL}
            >
              <span className="min-w-0 truncate">{forecast.label}</span>
              <span className="flex-none font-jetbrains-mono font-bold text-blue-900 dark:text-blue-900-dark">
                {aiValue(forecast)}
              </span>
              {forecast.type === "probability" && (
                <span className="-ml-1 flex-none text-blue-600 dark:text-blue-600-dark">
                  {t("chance")}
                </span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Autocast forecasts that fit no card, grouped by topic. Nothing for a state with none. */
export async function ExtraAutocastForecasts({
  state,
}: {
  state: StateConfig;
}) {
  const t = await getTranslations();
  const groups = AUTOCAST_EXTRA_FORECASTS[state.slug] ?? [];
  if (!groups.length) return null;

  return (
    <SectionCard id="more-autocast">
      <SectionHeader>
        {t("laborHubStateExtraAutocast", { state: state.name })}
      </SectionHeader>
      <p className="m-0 mt-3 max-w-3xl text-sm text-blue-700 dark:text-blue-700-dark sm:text-base">
        {t.rich("laborHubStateExtraAutocastIntro", {
          state: state.name,
          autocast: (chunks) => (
            <a
              href={AUTOCAST_HOME}
              target="_blank"
              rel="noopener noreferrer"
              className="text-inherit underline decoration-blue-400 underline-offset-2 hover:text-blue-900 dark:decoration-blue-400-dark dark:hover:text-blue-900-dark"
            >
              {chunks}
            </a>
          ),
        })}
      </p>
      <div className="mt-5 flex flex-col gap-5">
        {groups.map(({ topic, forecasts }) => (
          <div key={topic} className="flex min-w-0 flex-col gap-2">
            <h3 className="m-0 text-xs font-semibold uppercase tracking-[0.08em] text-blue-700 dark:text-blue-700-dark">
              {topic}
            </h3>
            <ul className="m-0 flex list-none flex-wrap items-center gap-2 p-0">
              {forecasts.map((forecast) => (
                <li key={forecast.url} className="flex min-w-0 max-w-full">
                  <a
                    href={forecast.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`${forecast.label}: ${forecast.value}`}
                    className={PILL}
                  >
                    <span className="min-w-0 truncate">{forecast.label}</span>
                    <span className="flex-none font-jetbrains-mono font-bold text-blue-900 dark:text-blue-900-dark">
                      {forecast.value}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </SectionCard>
  );
}
