import Link from "next/link";

import cn from "@/utils/core/cn";
import { getPublicSettings } from "@/utils/public_settings.server";

import FutureEvalSubsectionHeader from "./futureeval-benchmark-headers";
import { FE_COLORS, FE_TYPOGRAPHY } from "../../theme";
import { MINIBENCH_SCORED_QUESTIONS } from "./pros-vs-bots/config";
import {
  PROS_VS_BOTS_CSV_PATH,
  SEASON_SUMMARY_ROWS,
} from "./pros-vs-bots/rows";

const formatCount = (value: number) => value.toLocaleString("en-US");
const formatScore = (value: number) =>
  (Number.isInteger(value) ? value.toFixed(1) : String(value)).replace(
    "-",
    "\u2212"
  );

const FutureEvalBenchmarkData: React.FC = () => {
  const { PUBLIC_AUTHENTICATION_REQUIRED } = getPublicSettings();

  const botQuestionTotal = SEASON_SUMMARY_ROWS.reduce(
    (total, row) => total + row.botQuestions,
    0
  );
  const proQuestionTotal = SEASON_SUMMARY_ROWS.reduce(
    (total, row) => total + (row.proComparison?.questions ?? 0),
    0
  );
  const firstSeason = SEASON_SUMMARY_ROWS[0]?.season ?? "";
  const lastSeason = SEASON_SUMMARY_ROWS.at(-1)?.season ?? "";

  const stats = [
    {
      value: botQuestionTotal,
      label: "Bot tournament questions scored",
      detail: `${SEASON_SUMMARY_ROWS.length} seasons, ${firstSeason} to ${lastSeason}`,
    },
    {
      value: MINIBENCH_SCORED_QUESTIONS.count,
      label: "MiniBench questions scored",
      detail: MINIBENCH_SCORED_QUESTIONS.period,
    },
    {
      value: proQuestionTotal,
      label: "Questions also forecast by Pros",
      detail: "Used for Pros vs. Bots",
    },
  ];

  return (
    <div>
      <FutureEvalSubsectionHeader
        title="Benchmark Data"
        subtitle={
          <>
            Every question in our tournaments is open to bots. Pros forecast
            about 100 per season, and those shared questions are where the Pros
            vs. Bots comparison comes from. Pro lead is the Pros&apos; average
            head-to-head score against the bot team on them; 0 is a tie.
          </>
        }
      />

      <dl className="m-0 mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className={cn("rounded-md border p-3 sm:p-4", FE_COLORS.cardBorder)}
          >
            <dt className={cn(FE_TYPOGRAPHY.label, FE_COLORS.textSubheading)}>
              {stat.label}
            </dt>
            <dd className="m-0">
              <span
                className={cn(
                  "block font-newsreader text-2xl tabular-nums sm:text-4xl",
                  FE_COLORS.textHeading
                )}
              >
                {formatCount(stat.value)}
              </span>
              <span
                className={cn(FE_TYPOGRAPHY.bodySmall, FE_COLORS.textMuted)}
              >
                {stat.detail}
              </span>
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 overflow-x-auto">
        <table
          className={cn(
            "w-full border-collapse text-left text-xs tabular-nums sm:text-sm",
            FE_COLORS.textHeading
          )}
        >
          <caption className="sr-only">
            Questions and Pros vs. Bots results by bot tournament season
          </caption>
          <thead>
            <tr
              className={cn(
                "border-b",
                FE_COLORS.borderSubtle,
                FE_COLORS.textSubheading
              )}
            >
              <th scope="col" className="py-2 pr-2 font-medium sm:pr-3">
                Season
              </th>
              <th scope="col" className="py-2 pr-2 font-medium sm:pr-3">
                Bot questions
              </th>
              <th scope="col" className="py-2 pr-2 font-medium sm:pr-3">
                With Pros
              </th>
              <th scope="col" className="py-2 pr-2 font-medium sm:pr-3">
                Pro lead
              </th>
              <th scope="col" className="py-2 pr-2 font-medium sm:pr-3">
                95% CI
              </th>
              <th scope="col" className="py-2 font-medium">
                Significant
              </th>
            </tr>
          </thead>
          <tbody>
            {[...SEASON_SUMMARY_ROWS].reverse().map((row) => {
              const comparison = row.proComparison;
              return (
                <tr
                  key={row.season}
                  className={cn(
                    "border-b last:border-0",
                    FE_COLORS.borderSubtle
                  )}
                >
                  <th scope="row" className="py-2 pr-2 font-normal sm:pr-3">
                    <Link
                      href={row.analysisPath}
                      className={cn(FE_TYPOGRAPHY.link, FE_COLORS.textAccent)}
                    >
                      {row.season}
                    </Link>
                    {comparison?.questionTypes === "Binary only" && (
                      <span className={cn("block", FE_COLORS.textMuted)}>
                        Binary only
                      </span>
                    )}
                  </th>
                  <td className="py-2 pr-2 sm:pr-3">
                    {formatCount(row.botQuestions)}
                  </td>
                  {comparison ? (
                    <>
                      <td className="py-2 pr-2 sm:pr-3">
                        {comparison.questions}
                      </td>
                      <td className="py-2 pr-2 sm:pr-3">
                        {formatScore(comparison.proLead)}
                      </td>
                      <td className="py-2 pr-2 sm:pr-3">
                        {formatScore(comparison.ciLower)} to{" "}
                        {formatScore(comparison.ciUpper)}
                      </td>
                      <td className="py-2">
                        {comparison.significant ? "Yes" : "No"}
                      </td>
                    </>
                  ) : (
                    <td colSpan={4} className={cn("py-2", FE_COLORS.textMuted)}>
                      No Pro comparison
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div
        className={cn(
          "mt-4 flex flex-wrap gap-x-6 gap-y-2",
          FE_TYPOGRAPHY.bodySmall
        )}
      >
        {!PUBLIC_AUTHENTICATION_REQUIRED && (
          <Link
            href={PROS_VS_BOTS_CSV_PATH}
            className={cn(FE_TYPOGRAPHY.link, FE_COLORS.textAccent)}
          >
            Download as CSV
          </Link>
        )}
        <Link
          href="/futureeval/leaderboard"
          className={cn(FE_TYPOGRAPHY.link, FE_COLORS.textAccent)}
        >
          Full model leaderboard with 95% CIs
        </Link>
        <Link
          href="/notebooks/38928/bot-tournament-resources-page/"
          className={cn(FE_TYPOGRAPHY.link, FE_COLORS.textAccent)}
        >
          All results and analyses
        </Link>
      </div>
    </div>
  );
};

export default FutureEvalBenchmarkData;
