import { getTranslations } from "next-intl/server";

import cn from "@/utils/core/cn";

import { CopyPlaceholder } from "./copy_placeholder";
import { AiForecastPills, ProReasoningPill } from "./forecast_foot";
import { KeyFactorList } from "./key_factor_list";
import { StateForecastChart } from "./state_forecast_chart";
import { formatSignedPercent } from "../../jobs/helpers/format";
import { AUTOCAST_FORECASTS } from "../data/autocast_forecasts";
import { KEY_FACTORS } from "../data/key_factors";
import { type StateConfig } from "../data/states";
import { comparisonsFor } from "../helpers/comparison";
import { type StateForecast } from "../helpers/fetch_state_forecasts";
import {
  historyAsChange,
  levelDirection,
  percentChangeToLevel,
  projectedPercentChange,
  roundLevel,
  toChange,
} from "../helpers/levels";

const HISTORY_FROM = 2015;

function signTextClass(value: number | null | undefined) {
  if (value == null || value === 0)
    return "text-blue-700 dark:text-blue-700-dark";
  return value < 0
    ? "text-mc-option-2 dark:text-mc-option-2-dark"
    : "text-mc-option-3 dark:text-mc-option-3-dark";
}

type Props = {
  forecast: StateForecast;
  state: StateConfig;
  locale: string;
  id?: string;
};

export async function ForecastCard({ forecast, state, locale, id }: Props) {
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
  const comparisons = comparisonsFor(
    forecast,
    state.name,
    t("laborHubStateUs")
  );
  const chartHistory = isShare ? [] : historyAsChange(history, HISTORY_FROM);
  const hasChart = chartHistory.length > 1;

  const forecastLevel =
    forecast.unit === "weeks"
      ? (forecast.value?.median ?? null)
      : percentChangeToLevel(level2025, change?.median);

  const headValue = isShare
    ? forecast.value
      ? `${Number(forecast.value.median.toFixed(1))}%`
      : "—"
    : formatSignedPercent(change?.median ?? null);

  const levelLine = (() => {
    if (level2025 == null || !forecast.value) return null;
    if (isShare) {
      const shownMedian = Number(forecast.value.median.toFixed(1));
      const shownBase = Number(level2025.toFixed(1));
      return t("laborHubStateShareLevel", {
        direction: levelDirection(
          shownMedian - shownBase,
          shownMedian,
          shownBase
        ),
        base: `${shownBase}%`,
      });
    }
    if (forecastLevel == null || !forecast.levelUnit || !change) return null;
    const shownLevel = roundLevel(forecastLevel);
    return t("laborHubStateLevel", {
      level: numbers.format(shownLevel),
      unit: forecast.levelUnit,
      timing: forecast.levelTiming ?? "year",
      year: forecast.targetYear,
      direction: levelDirection(
        Number(change.median.toFixed(1)),
        shownLevel,
        Math.round(level2025)
      ),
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

  const keyFactors = KEY_FACTORS[state.slug]?.[forecast.key];
  const behind = keyFactors?.length ? (
    <KeyFactorList factors={keyFactors} />
  ) : (
    <CopyPlaceholder>{t("laborHubStatePlaceholderBehind")}</CopyPlaceholder>
  );
  const aiForecasts = AUTOCAST_FORECASTS[state.slug]?.[forecast.key] ?? [];

  return (
    <article
      id={id}
      className="rounded-md bg-gray-0 px-5 py-6 @container dark:bg-gray-0-dark sm:px-9 sm:py-8 print:break-inside-avoid"
    >
      <div
        className={cn(
          "grid gap-6",
          hasChart &&
            "@[52rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] @[52rem]:grid-rows-[auto_1fr] @[52rem]:gap-x-10"
        )}
      >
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
        </div>

        {hasChart && (
          <div className="flex min-w-0 @[52rem]:col-start-2 @[52rem]:row-span-2 @[52rem]:row-start-1">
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
              comparisons={comparisons}
              sourceLine={sourceLine}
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
        )}

        <div className="flex min-w-0 flex-col gap-3 border-t border-blue-200 pt-5 dark:border-blue-200-dark">
          {behind}
          {forecast.url && <ProReasoningPill url={forecast.url} />}
          <AiForecastPills forecasts={aiForecasts} />
          {!hasChart && (
            <p className="m-0 text-xs text-gray-500 dark:text-gray-500-dark">
              {sourceLine}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
