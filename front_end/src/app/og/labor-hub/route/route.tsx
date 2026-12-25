import { NextRequest } from "next/server";

import { fetchJobsTableData } from "@/app/(main)/labor-hub/helpers/fetch_jobs_data";
import { parseOgTheme } from "@/utils/og/theme";

import { ogRouteResponse, upstreamError } from "../../_og/response.server";
import { OgJobRow } from "../_og/jobs_chart";
import { LaborHubCard } from "../_og/labor_hub_card";

export async function GET(req: NextRequest) {
  const theme = parseOgTheme(req.nextUrl.searchParams.get("theme"), "dark");

  let jobs: OgJobRow[];
  try {
    const { columns, rows } = await fetchJobsTableData({
      labels: ["2027", "2030", "2035"],
    });
    // Row cells are [name, ...values by column]; the chart shows the last year.
    const yearIndex = columns.length;
    jobs = rows.flatMap((row) => {
      const value = yearIndex > 0 ? row[yearIndex] : null;
      return typeof value === "number" ? [{ name: String(row[0]), value }] : [];
    });
  } catch (error) {
    return upstreamError(error, "Failed to load the labor hub forecasts.");
  }

  return ogRouteResponse(
    <LaborHubCard jobs={jobs} theme={theme} />,
    "Failed to generate the labor hub image."
  );
}
