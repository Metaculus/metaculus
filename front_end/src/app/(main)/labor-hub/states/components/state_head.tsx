import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { CopyPlaceholder } from "./copy_placeholder";
import { PdfDownloadButton } from "../../components/pdf_download_button";
import { type StateConfig } from "../data/states";
import { type StateForecast } from "../helpers/fetch_state_forecasts";
import { formatForecastValue } from "../helpers/format_forecast";
import { BASE_YEAR } from "../helpers/levels";

type Props = {
  state: StateConfig;
  top: StateForecast[];
  updated: string | null;
  locale: string;
};

export async function StateHead({ state, top, updated, locale }: Props) {
  const t = await getTranslations();
  const format = (value: number | null, forecast: StateForecast) =>
    formatForecastValue(value, forecast.unit, locale);

  return (
    <header className="rounded-md bg-gray-0 px-5 py-6 dark:bg-gray-0-dark sm:px-9 sm:py-8">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-8">
        <div className="flex min-w-0 flex-col">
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
          <div className="mt-4 max-w-xl">
            {state.intro ? (
              <p className="m-0 text-base leading-relaxed text-blue-700 dark:text-blue-700-dark sm:text-lg">
                {state.intro}
              </p>
            ) : (
              <CopyPlaceholder>
                {t("laborHubStatePlaceholderIntro")}
              </CopyPlaceholder>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 lg:justify-end">
            {updated && (
              <span className="text-sm text-blue-700 dark:text-blue-700-dark">
                {t("laborHubStateLastUpdated", { date: updated })}
              </span>
            )}
            <a
              href={`/labor-hub/states/${state.slug}/csv/`}
              download
              className="rounded-full border border-blue-500 px-3 py-1 text-sm font-medium text-blue-800 no-underline transition-colors hover:bg-blue-100 dark:border-blue-500-dark dark:text-blue-800-dark dark:hover:bg-blue-100-dark print:hidden"
            >
              {t("laborHubStateDownloadCsv")}
            </a>
            <PdfDownloadButton
              labelled
              pdf={{
                url: `/labor-hub/states/${state.slug}/pdf/`,
                fileName: `${state.slug}-ai-workforce-forecasts.pdf`,
              }}
            />
          </div>

          <ul className="m-0 hidden list-none grid-cols-2 gap-3 p-0 sm:grid">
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
                  className="rounded-md border border-blue-300 bg-blue-100 p-4 dark:border-blue-300-dark dark:bg-blue-100-dark"
                >
                  <div className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-700-dark">
                    {forecast.shortTitle} ·{" "}
                    {isWeeks
                      ? t("laborHubStateInYear", { year: forecast.targetYear })
                      : `${BASE_YEAR} → ${forecast.targetYear}`}
                  </div>
                  <div className="mt-1 font-jetbrains-mono text-[30px] font-bold leading-tight tracking-tight text-blue-900 dark:text-blue-900-dark">
                    {format(value?.median ?? null, forecast)}
                  </div>
                  {range && (
                    <div className="mt-1.5 text-[13px] text-blue-700 dark:text-blue-700-dark">
                      {isWeeks
                        ? `${t("laborHubStateWeeksAMonth")} · ${range}`
                        : range}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </header>
  );
}
