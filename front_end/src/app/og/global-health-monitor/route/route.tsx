import { HubHeroCard } from "../../_og/hub_hero_card";
import { ogRouteResponse } from "../../_og/response.server";

// `?theme=` is accepted for existing links; the card is the same in both.
export function GET() {
  return ogRouteResponse(
    <HubHeroCard
      glows={["rgba(159,209,188,0.18)", "rgba(232,130,122,0.16)"]}
      title={[
        { text: "Global Health", color: "#d7e7f7" },
        { text: "Monitor", color: "#9fd1bc" },
      ]}
      description={[
        "Forecasts on infectious disease threats from Metaculus Pro",
        "Forecasters, updated live and summarized every month.",
      ]}
    />,
    "Failed to generate the Global Health Monitor image."
  );
}
