import { createTranslator } from "next-intl";

import enMessages from "@/../messages/en.json";
import { ogColors, OgTheme } from "@/utils/og/theme";

// The screenshot service always rendered with an English browser, and one
// image URL is cached for every visitor, so the card is English-only.
export const OG_LOCALE = "en";

const translator = createTranslator({
  locale: OG_LOCALE,
  messages: enMessages,
});

export type OgTranslator = typeof translator;

export type OgContext = {
  theme: OgTheme;
  color: ReturnType<typeof ogColors>;
  t: OgTranslator;
  locale: string;
};

export function createOgContext(theme: OgTheme): OgContext {
  return {
    theme,
    color: ogColors(theme),
    t: translator,
    locale: OG_LOCALE,
  };
}
