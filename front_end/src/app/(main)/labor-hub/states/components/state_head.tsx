import { faFileLines } from "@fortawesome/free-regular-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { type ReactNode } from "react";

import Button from "@/components/ui/button";

import { PdfDownloadButton } from "../../components/pdf_download_button";
import { AWF_CONTACT_EMAIL, CENTER_FOR_CIVIC_FUTURES_URL } from "../constants";
import { AUTOCAST_EXTRA_FORECASTS } from "../data/autocast_forecasts";
import { type StateConfig } from "../data/states";
import { type StateForecast } from "../helpers/fetch_state_forecasts";
import { formatForecastValue } from "../helpers/format_forecast";

// Small enough on phones for both buttons to sit side by side.
const DOWNLOAD_BUTTON = "px-3 text-sm xs:px-4 xs:text-base";

const INLINE_LINK =
  "text-inherit underline decoration-blue-400 underline-offset-2 hover:text-blue-900 hover:decoration-current dark:decoration-blue-400-dark dark:hover:text-blue-900-dark";

type Props = {
  state: StateConfig;
  top: StateForecast[];
  own: StateForecast[];
  locale: string;
};

export async function StateHead({ state, top, own, locale }: Props) {
  const t = await getTranslations();
  const external = (href: string) => (chunks: ReactNode) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={INLINE_LINK}
    >
      {chunks}
    </a>
  );
  const about = (chunks: ReactNode) => (
    <a href="#about" className={INLINE_LINK}>
      {chunks}
    </a>
  );
  const jumpLinks = [
    ...[...top, ...own].map((forecast) => ({
      href: `#${forecast.key}`,
      label: forecast.navLabel ?? forecast.shortTitle,
    })),
    ...(AUTOCAST_EXTRA_FORECASTS[state.slug]?.length
      ? [
          {
            href: "#more-autocast",
            label: t("laborHubStateExtraAutocastLink"),
          },
        ]
      : []),
    { href: "#about", label: t("laborHubStateMethodology") },
  ];
  const format = (value: number | null, forecast: StateForecast) =>
    formatForecastValue(value, forecast.unit, locale);

  return (
    <header className="rounded-md bg-gray-0 px-5 py-6 dark:bg-gray-0-dark sm:px-9 sm:py-8">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-8">
        <div className="flex min-w-0 flex-col justify-between gap-6">
          <div>
            <nav
              aria-label="Breadcrumb"
              className="mb-3 flex items-center gap-2 text-sm text-blue-700 dark:text-blue-700-dark"
            >
              <Link
                href="/labor-hub/"
                className="font-medium no-underline transition-colors hover:text-blue-900 dark:hover:text-blue-900-dark"
              >
                {t("laborHub")}
              </Link>
              <span
                aria-hidden="true"
                className="text-blue-500 dark:text-blue-500-dark"
              >
                /
              </span>
              <span>{t("laborHubStatesBreadcrumb")}</span>
              <span
                aria-hidden="true"
                className="hidden text-blue-500 dark:text-blue-500-dark sm:inline"
              >
                /
              </span>
              <span className="hidden font-semibold text-blue-900 dark:text-blue-900-dark sm:inline">
                {state.name}
              </span>
            </nav>
            <h1 className="m-0 text-3xl font-extrabold leading-[1.05] tracking-tight text-blue-900 [text-wrap:balance] dark:text-blue-900-dark sm:text-5xl">
              {t("laborHubStateTitle", { state: state.name })}
            </h1>
            <p className="m-0 mt-3 text-sm font-medium text-blue-700 dark:text-blue-700-dark">
              {t.rich("laborHubStateProjectLine", {
                ccf: external(CENTER_FOR_CIVIC_FUTURES_URL),
                metaculus: (chunks) => (
                  <Link href="/about/" className={INLINE_LINK}>
                    {chunks}
                  </Link>
                ),
              })}
            </p>
            <p className="m-0 mt-4 max-w-xl text-base leading-relaxed text-blue-700 dark:text-blue-700-dark sm:text-lg lg:max-w-none">
              {state.intro ??
                t.rich("laborHubStateIntro", {
                  state: state.name,
                  code: state.code,
                  about,
                })}
            </p>
            <p className="m-0 mt-3 max-w-xl text-sm leading-relaxed text-blue-700 dark:text-blue-700-dark lg:max-w-none">
              {t.rich("laborHubStateHowTo", {
                about,
                email: (chunks) => (
                  <a
                    href={`mailto:${AWF_CONTACT_EMAIL}`}
                    className={INLINE_LINK}
                  >
                    {chunks}
                  </a>
                ),
              })}
            </p>
            <nav
              aria-label={t("laborHubStateOnThisPage")}
              className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-blue-700 dark:text-blue-700-dark print:hidden"
            >
              <span className="font-semibold">
                {t("laborHubStateOnThisPage")}:
              </span>
              {jumpLinks.map((link, index) => (
                <span key={link.href} className="flex items-baseline gap-x-2">
                  {index > 0 && <span aria-hidden="true">·</span>}
                  <a href={link.href} className={INLINE_LINK}>
                    {link.label}
                  </a>
                </span>
              ))}
            </nav>
          </div>

          <div className="flex flex-col gap-3">
            <span className="text-sm text-blue-700 dark:text-blue-700-dark">
              {t("laborHubStateForecastsMade")}
            </span>
            <div className="flex flex-wrap gap-2 print:hidden">
              <Button
                href={`/labor-hub/states/${state.slug}/csv/`}
                download
                prefetch={false}
                variant="tertiary"
                size="md"
                className={DOWNLOAD_BUTTON}
              >
                <FontAwesomeIcon icon={faFileLines} />
                {t("laborHubStateDownloadCsv")}
              </Button>
              <PdfDownloadButton
                labelled
                className={DOWNLOAD_BUTTON}
                pdf={{
                  url: `/labor-hub/states/${state.slug}/pdf/`,
                  fileName: `${state.slug}-ai-workforce-forecasts.pdf`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Equal rows that fill the column, so a two-line label doesn't
            leave its neighbours short. */}
        <ul className="m-0 hidden min-w-0 list-none auto-rows-fr grid-cols-2 gap-3 p-0 sm:grid lg:grid-cols-1">
          {top.map((forecast) => {
            const value = forecast.value;
            const isWeeks = forecast.unit === "weeks";
            const range =
              value && value.lower != null && value.upper != null
                ? t("laborHubStateRange", {
                    lower: format(value.lower, forecast),
                    upper: format(value.upper, forecast),
                  })
                : null;
            return (
              <li
                key={forecast.key}
                className="flex flex-col rounded-md border border-blue-300 bg-blue-100 p-4 dark:border-blue-300-dark dark:bg-blue-100-dark"
              >
                <div className="text-sm font-semibold leading-snug text-blue-800 dark:text-blue-800-dark">
                  {isWeeks
                    ? t("laborHubStateUnemploymentTileLabel")
                    : forecast.shortTitle}
                </div>
                <div className="mt-auto pt-1.5">
                  <div className="font-jetbrains-mono text-[30px] font-bold leading-tight tracking-tight text-blue-900 dark:text-blue-900-dark">
                    {format(value?.median ?? null, forecast)}
                    <span className="ml-1 whitespace-nowrap font-sans text-sm font-medium tracking-normal text-blue-600 dark:text-blue-600-dark">
                      {" "}
                      {isWeeks
                        ? t("laborHubStateInYear", {
                            year: forecast.targetYear,
                          })
                        : t("laborHubStateByYear", {
                            year: forecast.targetYear,
                          })}
                    </span>
                  </div>
                  {range && (
                    <div className="mt-1 text-[13px] tabular-nums text-blue-600 dark:text-blue-600-dark">
                      {range}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </header>
  );
}
