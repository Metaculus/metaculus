import { NextRequest, NextResponse } from "next/server";

import { getPublicSettings } from "@/utils/public_settings.server";

import { getStateBySlug } from "../../data/states";
import { fetchStatePageData } from "../../helpers/fetch_state_forecasts";
import { buildStateCsv } from "../../helpers/state_csv";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const state = getStateBySlug(slug);
  if (!state) {
    return NextResponse.json({ error: "Unknown state." }, { status: 404 });
  }

  const data = await fetchStatePageData(state);
  const { PUBLIC_APP_URL } = getPublicSettings();
  const csv = buildStateCsv(state, data, PUBLIC_APP_URL.replace(/\/$/, ""));

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-ai-workforce-forecasts.csv"`,
    },
  });
}
