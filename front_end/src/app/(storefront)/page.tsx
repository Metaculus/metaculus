import type { Metadata } from "next";
import { redirect } from "next/navigation";

import OnboardingCheck from "@/components/onboarding/onboarding_check";
import serverMiscApi from "@/services/api/misc/misc.server";
import ServerPostsApi from "@/services/api/posts/posts.server";
import { getPublicSettings } from "@/utils/public_settings.server";

import FeaturedInMarquee from "./components/featured_in_marquee";
import ForecastsCarouselSection from "./components/forecasts_carousel_section";
import HeroSection from "./components/hero_section";
import { FILTERS } from "./components/homepage_filters";
import StaffPicks from "./components/staff_picks";
import EmailConfirmation from "../(main)/(home)/components/email_confirmation";

// ChatGPT business profile verification
export const metadata: Metadata = {
  other: {
    "business-profile-verification":
      "7YLrD1Zo9AmVYKi3TSQATTTlupkWjidepSmzHkYF5XY",
  },
};

// Edit this list to update Staff Picks on the storefront
const STAFF_PICKS = [
  {
    name: "US Midterms",
    emoji: "🇺🇸",
    url: "/midterms-2026",
  },
  {
    name: "Iran War",
    emoji: "💥",
    url: "/questions/?topic=2026-iran-war&for_main_feed=false",
  },
  {
    name: "Metaculus Cup",
    emoji: "⚔️",
    url: "/tournament/metaculus-cup-fall-2026/",
  },
  {
    name: "Top Questions",
    emoji: "❓",
    url: "/questions/?topic=top-50&for_main_feed=false",
  },
  {
    name: "Current Events",
    emoji: "🗞️",
    url: "/tournament/current-events/",
  },
  {
    name: "Artificial Intelligence",
    emoji: "🤖",
    url: "/questions/?categories=artificial-intelligence&for_main_feed=false",
  },
  {
    name: "Geopolitics",
    emoji: "🌍",
    url: "/questions/?categories=geopolitics&for_main_feed=false",
  },
  {
    name: "Economy and Business",
    emoji: "💼",
    url: "/questions/?categories=economy-business&for_main_feed=false",
  },
  {
    name: "Space",
    emoji: "🚀",
    url: "/questions/?categories=space&for_main_feed=false",
  },
];

export default async function Home() {
  const { PUBLIC_LANDING_PAGE_URL } = getPublicSettings();

  if (PUBLIC_LANDING_PAGE_URL !== "/") {
    return redirect(PUBLIC_LANDING_PAGE_URL);
  }

  const fallbackSiteStats = {
    predictions: 2133159,
    questions: 17357,
    resolved_questions: 6654,
    years_of_predictions: 10,
  };

  const [initialNewsPosts, siteStats] = await Promise.all([
    ServerPostsApi.getPostsWithCP(FILTERS.popular),
    serverMiscApi.getSiteStats().catch(() => fallbackSiteStats),
  ]);

  return (
    <main className="mx-auto w-full max-w-[1180px] flex-1">
      <OnboardingCheck />
      <EmailConfirmation />
      <HeroSection stats={siteStats} />
      <StaffPicks items={STAFF_PICKS} />
      <ForecastsCarouselSection
        initialPosts={initialNewsPosts.results}
        className="mx-auto w-full px-4 pb-8"
      />
      <FeaturedInMarquee />
    </main>
  );
}
