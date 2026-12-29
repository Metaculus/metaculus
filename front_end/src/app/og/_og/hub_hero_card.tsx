import { interFont, interText } from "@/utils/og/fonts.server";
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
} from "@/utils/og/image_response.server";

import { lineBox, transparentOf } from "./layout";

const BG = "#1d2733";
const MUTED = "#bfd4ec";

type Props = {
  /** Glows in the top-right and bottom-left corners. */
  glows: [string, string];
  title: [{ text: string; color: string }, { text: string; color: string }];
  /** Description already broken into lines (the page balanced them). */
  description: string[];
};

/** Hub landing card: brand eyebrow, two-tone title, short description. */
export function HubHeroCard({ glows, title, description }: Props) {
  const [topRight, bottomLeft] = glows;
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
          left: 0,
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          backgroundImage: `radial-gradient(circle at 80% 20%, ${topRight}, ${transparentOf(topRight)} 60%), radial-gradient(circle at 20% 80%, ${bottomLeft}, ${transparentOf(bottomLeft)} 60%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          boxSizing: "border-box",
          padding: 80,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            display: "flex",
            ...interText(24, 500, 36),
            letterSpacing: 4.8,
            color: MUTED,
          }}
        >
          METACULUS
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              ...interFont(88, 700),
              letterSpacing: -2.64,
            }}
          >
            {title.map(({ text, color }) => (
              <div key={text} style={{ ...lineBox(88, 1.05), color }}>
                {text}
              </div>
            ))}
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              ...interFont(28, 400),
              color: MUTED,
            }}
          >
            {description.map((line) => (
              <div key={line} style={lineBox(28, 1.35)}>
                {line}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
