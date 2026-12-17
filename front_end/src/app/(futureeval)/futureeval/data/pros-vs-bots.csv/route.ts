import { getPublicSettings } from "@/utils/public_settings.server";

import {
  PROS_VS_BOTS_ROWS,
  prosVsBotsCsv,
} from "../../components/benchmark/pros-vs-bots/rows";

// proxy.ts skips paths with a file extension, so its login gate is re-checked here.
export function GET() {
  const { PUBLIC_AUTHENTICATION_REQUIRED, PUBLIC_APP_URL } =
    getPublicSettings();
  if (PUBLIC_AUTHENTICATION_REQUIRED) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(prosVsBotsCsv(PROS_VS_BOTS_ROWS, PUBLIC_APP_URL), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'inline; filename="futureeval-pros-vs-bots.csv"',
      "Cache-Control": "public, max-age=3600",
    },
  });
}
