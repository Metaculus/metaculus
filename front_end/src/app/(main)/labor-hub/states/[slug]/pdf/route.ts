import { NextRequest, NextResponse } from "next/server";

import { renderHubPdf } from "@/utils/hub_pdf.server";

import { getStateBySlug } from "../../data/states";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const state = getStateBySlug(slug);
  if (!state) {
    return NextResponse.json({ error: "Unknown state." }, { status: 404 });
  }

  return renderHubPdf({
    request,
    path: `/labor-hub/states/${slug}/`,
    fileName: `${slug}-ai-workforce-forecasts.pdf`,
    label: `${state.name} state hub`,
  });
}
