import Link from "next/link";

import ServerLeaderboardApi from "@/services/api/leaderboard/leaderboard.server";
import { LeaderboardDetails } from "@/types/scoring";
import cn from "@/utils/core/cn";

import FutureEvalPerformanceLayers from "../components/benchmark/performance-layers/futureeval-performance-layers";
import FutureEvalContainer from "../components/futureeval-container";
import FutureEvalNavbar from "../components/futureeval-navbar";
import { FE_COLORS, FE_TYPOGRAPHY } from "../theme";

export const metadata = {
  title: "Performance Over Time (preview) | FutureEval | Metaculus",
  robots: { index: false, follow: false },
};

export default async function FutureEvalPerformancePreviewPage() {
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

  return (
    <div className="font-sans">
      <FutureEvalNavbar />
      <FutureEvalContainer>
        <section id="performance-over-time-preview">
          <h1
            className={cn(
              "m-0 text-left",
              FE_TYPOGRAPHY.h2,
              FE_COLORS.textHeading
            )}
          >
            Forecasting Performance Over Time
          </h1>
          <p
            className={cn(
              "m-0 mt-3 text-left",
              FE_TYPOGRAPHY.body,
              FE_COLORS.textSubheading
            )}
          >
            Model forecasting score vs. release date, with agents, coding
            harnesses and today&apos;s Custom Bots on the same scale.{" "}
            <Link
              className={cn(FE_TYPOGRAPHY.link, FE_COLORS.textAccent)}
              href="/futureeval/methodology#forecasting-performance-over-time"
            >
              Learn more
            </Link>
          </p>
          <FutureEvalPerformanceLayers entries={leaderboard?.entries ?? []} />
        </section>
      </FutureEvalContainer>
    </div>
  );
}
