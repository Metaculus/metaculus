import { NextRequest, NextResponse } from "next/server";

import { getJobBySlug } from "@/app/(main)/labor-hub/data";
import {
  fetchJobsData,
  getJobValueForYear,
} from "@/app/(main)/labor-hub/helpers/fetch_jobs_data";
import {
  WALL_YEARS,
  type WallYear,
} from "@/app/(main)/labor-hub/jobs/helpers/wall_types";

import {
  ogRouteResponse,
  upstreamError,
} from "../../../../_og/response.server";
import { JobShareCard } from "../_og/share_card";

type Params = { slug: string };

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<Params> }
) {
  const { slug } = await params;
  const job = getJobBySlug(slug);
  if (!job) {
    return NextResponse.json({ error: "unknown job" }, { status: 404 });
  }

  // Unknown years fall back to 2035; the value also lands in the filename.
  const yearParam = req.nextUrl.searchParams.get("year") ?? "2035";
  const year: WallYear = (WALL_YEARS as readonly string[]).includes(yearParam)
    ? (yearParam as WallYear)
    : "2035";
  const download = req.nextUrl.searchParams.get("download") === "1";

  let forecasts: Record<WallYear, number | null>;
  let forecasterCount: number | null;
  try {
    const { jobs } = await fetchJobsData();
    const withPost = jobs.find((j) => j.post_id === job.post_id);
    forecasts = {
      "2027": withPost ? getJobValueForYear(withPost, "2027") : null,
      "2030": withPost ? getJobValueForYear(withPost, "2030") : null,
      "2035": withPost ? getJobValueForYear(withPost, "2035") : null,
    };
    const question = withPost?.post?.group_of_questions?.questions?.[0];
    forecasterCount =
      question?.aggregations?.[question.default_aggregation_method]?.latest
        ?.forecaster_count ?? null;
  } catch (error) {
    return upstreamError(error, "Failed to load the job forecasts.");
  }

  const response = await ogRouteResponse(
    <JobShareCard
      jobName={job.name}
      forecasts={forecasts}
      forecasterCount={forecasterCount}
      year={year}
    />,
    "Failed to generate the job share image."
  );
  if (download && response.ok) {
    response.headers.set(
      "Content-Disposition",
      `attachment; filename="metaculus-${slug}-${year}.png"`
    );
  }
  return response;
}
