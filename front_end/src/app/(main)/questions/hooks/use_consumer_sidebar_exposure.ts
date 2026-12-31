import { useEffect } from "react";

import { ConsumerSidebarVariant } from "@/constants/experiments";
import { registerConsumerSidebarExposure } from "@/contexts/experiments_context";

const INTERACTION_EVENTS = [
  "scroll",
  "wheel",
  "pointerdown",
  "pointermove",
  "touchstart",
  "keydown",
];

/**
 * Counts a visitor as exposed on their first real interaction with the feed
 * instead of on page load, which keeps crawlers and prerenders that never
 * scroll, point or type out of every arm.
 */
export const useConsumerSidebarExposure = (
  variant: ConsumerSidebarVariant | null
) => {
  useEffect(() => {
    if (!variant) return;

    const controller = new AbortController();
    const onInteraction = () => {
      registerConsumerSidebarExposure(variant);
      controller.abort();
    };

    INTERACTION_EVENTS.forEach((event) =>
      window.addEventListener(event, onInteraction, {
        capture: true,
        passive: true,
        signal: controller.signal,
      })
    );
    return () => controller.abort();
  }, [variant]);
};
