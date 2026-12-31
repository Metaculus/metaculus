import ServerLeaderboardApi from "@/services/api/leaderboard/leaderboard.server";
import { LeaderboardDetails } from "@/types/scoring";
import { getPublicSettings } from "@/utils/public_settings.server";

import { PROS_VS_BOTS_CSV_PATH } from "./components/benchmark/pros-vs-bots/rows";
import FutureEvalScreen from "./components/futureeval-screen";

export const metadata = {
  title: "FutureEval | Metaculus",
  description:
    "Metaculus FutureEval measures AI's ability to predict future outcomes. Compare AI models against human pro forecasters on real-world forecasting questions.",
};

export default async function FutureEvalPage() {
  let leaderboard: LeaderboardDetails | null = null;

  try {
    leaderboard = await ServerLeaderboardApi.getGlobalLeaderboard(
      null,
      null,
      "manual",
      "Global Bot Leaderboard"
    );
  } catch (error) {
    console.error("Failed to fetch leaderboard data:", error);
  }

  // Provide fallback for error cases - components handle empty entries gracefully
  const safeLeaderboard =
    leaderboard ?? ({ entries: [] } as unknown as LeaderboardDetails);

  const { PUBLIC_APP_URL, PUBLIC_AUTHENTICATION_REQUIRED } =
    getPublicSettings();
  const prosVsBotsDatasetJsonLd = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: "FutureEval Pros vs. Bots results",
    description:
      "Season-by-season comparison of a team of 10 Metaculus Pro Forecasters against the top bots in the FutureEval bot tournaments, on the questions both teams answered. Each row gives the number of shared questions, the Pros' average head-to-head score lead with its 95% confidence interval, and a link to the full analysis.",
    url: `${PUBLIC_APP_URL}/futureeval/`,
    creator: {
      "@type": "Organization",
      name: "Metaculus",
      url: PUBLIC_APP_URL,
    },
    isAccessibleForFree: true,
    distribution: [
      {
        "@type": "DataDownload",
        encodingFormat: "text/csv",
        contentUrl: `${PUBLIC_APP_URL}${PROS_VS_BOTS_CSV_PATH}`,
      },
    ],
  };

  return (
    <>
      {!PUBLIC_AUTHENTICATION_REQUIRED && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(prosVsBotsDatasetJsonLd),
          }}
        />
      )}
      <FutureEvalScreen leaderboard={safeLeaderboard} current="benchmark" />
    </>
  );
}
