import { interFont } from "@/utils/og/fonts.server";
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
} from "@/utils/og/image_response.server";
import { OgTheme } from "@/utils/og/theme";

import { JobsChart, OgJobRow } from "./jobs_chart";
import { SponsorLogos } from "./sponsor_logos";
import { lineBox } from "../../_og/layout";

const BG = "#242931";
const CHART_LEFT = 564;
const CHART_WIDTH = 772;

const TITLE = [
  { text: "Labor Automation", color: "#d7e7f7" },
  { text: "Forecasting Hub", color: "#718ea8" },
];
// Balanced the way `text-wrap: balance` breaks it at 600px.
const DESCRIPTION = [
  "Real-time forecasts from our global",
  "forecasting community on the future",
  "of the US workforce as AI advances.",
];

/**
 * The jobs chart runs off the right edge behind a fade, with the hub title,
 * description and sponsor logos on the left. The theme only changes the
 * chart's colors.
 */
export function LaborHubCard({
  jobs,
  theme,
}: {
  jobs: OgJobRow[];
  theme: OgTheme;
}) {
  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
        overflow: "hidden",
        backgroundColor: BG,
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: CHART_LEFT,
          height: OG_IMAGE_HEIGHT,
          display: "flex",
          alignItems: "center",
        }}
      >
        <JobsChart width={CHART_WIDTH} jobs={jobs} theme={theme} />
      </div>
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 420,
          width: 420,
          height: OG_IMAGE_HEIGHT,
          backgroundImage: `linear-gradient(to right, ${BG} 0%, ${BG} 35%, rgba(36,41,49,0) 100%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 112,
          left: 72,
          width: 600,
          height: OG_IMAGE_HEIGHT - 112 - 72,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              ...interFont(72, 700),
              letterSpacing: -2.16,
            }}
          >
            {TITLE.map(({ text, color }) => (
              <div key={text} style={{ ...lineBox(72, 1.1), color }}>
                {text}
              </div>
            ))}
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              ...interFont(32, 400),
              color: "#bfd4ec",
            }}
          >
            {DESCRIPTION.map((line) => (
              <div key={line} style={lineBox(32, 1.35)}>
                {line}
              </div>
            ))}
          </div>
        </div>
        <SponsorLogos />
      </div>
    </div>
  );
}
