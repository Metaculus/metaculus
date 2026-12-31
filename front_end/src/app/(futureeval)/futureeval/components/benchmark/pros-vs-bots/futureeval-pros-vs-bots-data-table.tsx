import Link from "next/link";

import { getPublicSettings } from "@/utils/public_settings.server";

import { PROS_VS_BOTS_CSV_PATH, PROS_VS_BOTS_ROWS } from "./rows";

/**
 * Text version of the Pros vs. Bots chart for screen readers and text-only
 * readers, which get nothing from the chart's client-rendered SVG. Links skip
 * the tab order because sighted keyboard users can't see them. `sr-only` sits
 * on a wrapper because a table grows to fit its content and would widen the page.
 */
const FutureEvalProsVsBotsDataTable: React.FC = () => {
  const { PUBLIC_AUTHENTICATION_REQUIRED } = getPublicSettings();

  return (
    <div className="sr-only">
      <table>
        <caption>
          Pros vs. Bots results by season. Pro lead is the Pro team&apos;s
          average head-to-head score against the bot team on the questions both
          answered: 0 is a tie, and a positive value means the Pros were more
          accurate. A result is statistically significant when its 95%
          confidence interval excludes 0. The 2024 seasons asked only binary
          questions, and their question counts are weighted.
          {!PUBLIC_AUTHENTICATION_REQUIRED && (
            <>
              {" "}
              <Link href={PROS_VS_BOTS_CSV_PATH} tabIndex={-1}>
                Download this table as CSV
              </Link>
              .
            </>
          )}
        </caption>
        <thead>
          <tr>
            <th scope="col">Season</th>
            <th scope="col">Question types</th>
            <th scope="col">Questions both teams answered</th>
            <th scope="col">Bots in bot team</th>
            <th scope="col">Pro lead</th>
            <th scope="col">95% confidence interval</th>
            <th scope="col">Statistically significant</th>
            <th scope="col">Full analysis</th>
          </tr>
        </thead>
        <tbody>
          {PROS_VS_BOTS_ROWS.map((row) => (
            <tr key={`${row.season}-${row.questionTypes}`}>
              <th scope="row">{row.season}</th>
              <td>{row.questionTypes}</td>
              <td>{row.questions}</td>
              <td>{row.botTeamSize}</td>
              <td>{row.proLead}</td>
              <td>
                {row.ciLower} to {row.ciUpper}
              </td>
              <td>{row.significant ? "Yes" : "No"}</td>
              <td>
                <Link href={row.analysisPath} tabIndex={-1}>
                  {row.season} analysis
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default FutureEvalProsVsBotsDataTable;
