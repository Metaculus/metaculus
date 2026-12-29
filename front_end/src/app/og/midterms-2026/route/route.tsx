import { HubHeroCard } from "../../_og/hub_hero_card";
import { ogRouteResponse } from "../../_og/response.server";

// `?theme=` is accepted for existing links; the card is the same in both.
export function GET() {
  return ogRouteResponse(
    <HubHeroCard
      glows={["rgba(107,122,232,0.18)", "rgba(232,130,122,0.18)"]}
      title={[
        { text: "2026 US", color: "#d7e7f7" },
        { text: "Midterm Elections", color: "#6B7AE8" },
      ]}
      description={[
        "Real-time forecasts from the Metaculus",
        "community on the 2026 US midterm elections.",
      ]}
    />,
    "Failed to generate the midterms image."
  );
}
