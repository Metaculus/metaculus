import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { type ReactNode } from "react";

import cn from "@/utils/core/cn";

import { CopyPlaceholder } from "./copy_placeholder";
import { RangeRanking, signTextClass } from "./range_ranking";
import { StateForecastChart } from "./state_forecast_chart";
import { formatSignedPercent } from "../../jobs/helpers/format";
import { type StateConfig } from "../data/states";
import { type StateForecast } from "../helpers/fetch_state_forecasts";
import {
  historyAsChange,
  percentChangeToLevel,
  projectedPercentChange,
  roundLevel,
  toChange,
} from "../helpers/levels";
import { comparisonRows } from "../helpers/ranking";

const HISTORY_FROM = 2015;

type Props = {
  forecast: StateForecast;
  state: StateConfig;
  locale: string;
  /** What Compare adds inside the card, if anything. */
  comparison?: ReactNode;
  id?: string;
};

export async function ForecastCard({
  forecast,
  state,
  locale,
  comparison,
  id,
}: Props) {
  const t = await getTranslations();
  const numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const history = forecast.history;
  const level2025 = history?.level2025 ?? null;
  const isShare = forecast.unit === "percent";
  const change = toChange(forecast.value, forecast.unit, level2025);
  const projection =
    forecast.unit === "percentChange" && history?.projection
      ? projectedPercentChange(history.projection, forecast.targetYear)
      : null;
  const rows = comparisonRows(forecast, state.name, t("laborHubStateUs"));
  const chartHistory = isShare ? [] : historyAsChange(history, HISTORY_FROM);
  const hasChart = chartHistory.length > 1;

  const forecastLevel =
    forecast.unit === "weeks"
      ? forecast.value?.median ?? null
      : percentChangeToLevel(level2025, change?.median);

  const headValue = isShare
    ? forecast.value
      ? `${Number(forecast.value.median.toFixed(1))}%`
      : "—"
    : formatSignedPercent(change?.median ?? null);

  const levelLine = (() => {
    if (level2025 == null || !forecast.value) return null;
    if (isShare) {
      return t("laborHubStateShareLevel", {
        direction: forecast.value.median < level2025 ? "down" : "up",
        base: `${Number(level2025.toFixed(1))}%`,
      });
    }
    if (forecastLevel == null || !forecast.levelUnit) return null;
    return t("laborHubStateLevel", {
      level: numbers.format(roundLevel(forecastLevel)),
      unit: forecast.levelUnit,
      timing: forecast.levelTiming ?? "year",
      year: forecast.targetYear,
      direction: forecastLevel < level2025 ? "down" : "up",
      base: numbers.format(level2025),
    });
  })();

  const sourceLine = [
    t("laborHubStateSource", { source: forecast.source }),
    history?.projection && projection != null
      ? t("laborHubStateProjectionSource", {
          agency: state.projectionName.agency,
          from: history.projection.baseYear,
          to: history.projection.targetYear,
        })
      : null,
  ]
    .filter(Boolean)
    .join(" ");

  const behind = forecast.behind ? (
    <p className="m-0 text-sm leading-relaxed text-blue-800 dark:text-blue-800-dark">
      {forecast.behind}
    </p>
  ) : (
    <CopyPlaceholder>{t("laborHubStatePlaceholderBehind")}</CopyPlaceholder>
  );
  const informs = forecast.informs ? (
    <p className="m-0 text-sm leading-relaxed text-blue-800 dark:text-blue-800-dark">
      {forecast.informs}
    </p>
  ) : (
    <CopyPlaceholder>{t("laborHubStatePlaceholderInforms")}</CopyPlaceholder>
  );
  const reasoningLink = forecast.url && (
    <Link
      href={forecast.url}
      className="inline-flex items-center gap-1 text-sm font-semibold text-blue-900 underline decoration-blue-500 underline-offset-4 hover:decoration-blue-900 dark:text-blue-900-dark dark:decoration-blue-500-dark dark:hover:decoration-blue-900-dark"
    >
      {t("laborHubStateReadReasoning")}
      <span aria-hidden="true">→</span>
    </Link>
  );

  return (
    <article
      id={id}
      className="rounded-md bg-gray-0 px-5 py-6 @container dark:bg-gray-0-dark sm:px-9 sm:py-8 print:break-inside-avoid"
    >
      <div className="grid gap-6 @[52rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] @[52rem]:gap-10">
        <div className="flex min-w-0 flex-col gap-3">
          <div>
            <h2 className="m-0 text-xl font-bold leading-snug text-blue-900 [text-wrap:balance] dark:text-blue-900-dark sm:text-[22px]">
              {forecast.heading}
            </h2>
            {forecast.definition && (
              <p className="m-0 mt-1 text-[13px] text-blue-700 dark:text-blue-700-dark">
                {forecast.definition}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span
              className={cn(
                "font-jetbrains-mono text-[40px] font-bold leading-none tracking-tight sm:text-5xl",
                isShare
                  ? "text-blue-900 dark:text-blue-900-dark"
                  : signTextClass(change?.median)
              )}
            >
              {headValue}
            </span>
            <span className="text-lg font-bold text-blue-900 dark:text-blue-900-dark">
              {forecast.regionLabel ?? state.name}
            </span>
            {projection != null && (
              <span className="flex items-baseline gap-2 sm:ml-1 sm:border-l sm:border-blue-400 sm:pl-4 sm:dark:border-blue-400-dark">
                <span className="font-jetbrains-mono text-[22px] font-bold text-gray-700 dark:text-gray-700-dark">
                  {formatSignedPercent(projection)}
                </span>
                <span className="text-sm text-blue-700 dark:text-blue-700-dark">
                  {state.projectionName.long}
                </span>
              </span>
            )}
          </div>

          {levelLine && (
            <p className="m-0 text-[15px] text-blue-800 dark:text-blue-800-dark">
              {levelLine}
            </p>
          )}

          {comparison ??
            (rows.state && (
              <RangeRanking
                rows={[rows.state]}
                likelyRangeLabel={t("laborHubStateLikelyRange")}
                share={isShare}
                className="mt-1"
              />
            ))}

          {!hasChart && (
            <div className="mt-2 flex flex-col gap-3 @[52rem]:hidden">
              {behind}
              {informs}
              {reasoningLink}
              <p className="m-0 text-xs text-gray-500 dark:text-gray-500-dark">
                {sourceLine}
              </p>
            </div>
          )}
        </div>

        {hasChart ? (
          <div className="flex min-w-0 flex-col gap-2">
            <p className="order-last m-0 text-center text-xs text-gray-500 dark:text-gray-500-dark sm:order-first sm:text-right">
              {sourceLine}
            </p>
            <div className="h-[228px] @[52rem]:h-auto @[52rem]:min-h-[300px] @[52rem]:flex-1">
              <StateForecastChart
                history={chartHistory}
                targetYear={forecast.targetYear}
                forecast={change}
                forecastLevel={forecastLevel}
                projection={
                  projection != null
                    ? {
                        value: projection,
                        label: state.projectionName.short,
                      }
                    : null
                }
                regionLabel={forecast.regionLabel ?? state.name}
                locale={locale}
                levelUnitLabel={
                  forecast.levelUnit
                    ? t("laborHubStateHoverUnit", { unit: forecast.levelUnit })
                    : null
                }
                labels={{
                  historical: t("laborHubStateChartHistorical"),
                  forecast: t("laborHubStateChartForecast"),
                  mostLikely: t("laborHubStateMostLikely"),
                }}
                ariaLabel={t("laborHubStateChartLabel", {
                  title: forecast.heading,
                })}
              />
            </div>
          </div>
        ) : (
          <div className="hidden flex-col gap-3 @[52rem]:flex">
            {behind}
            {informs}
            {reasoningLink}
            <p className="m-0 mt-auto text-xs text-gray-500 dark:text-gray-500-dark">
              {sourceLine}
            </p>
          </div>
        )}
      </div>

      {hasChart && (
        <div className="mt-6 grid gap-4 border-t border-blue-200 pt-5 @[52rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] @[52rem]:gap-10 dark:border-blue-200-dark">
          <div className="flex flex-col gap-3">
            {behind}
            {reasoningLink}
          </div>
          <div>{informs}</div>
        </div>
      )}
    </article>
  );
}
