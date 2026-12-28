import { getAnalyticsCookieConsentGiven } from "@/app/(main)/components/cookies_banner";
import { safeSessionStorage } from "@/utils/core/storage";

const CONVERSION_TTL_MS = 5 * 60 * 1000;
const PIXEL_CHECK_INTERVAL_MS = 500;
// Only holds what sessionStorage did not accept
const unsavedConversions = new Map<string, string>();

export function deferConversion(key: string, data: Record<string, unknown>) {
  if (getAnalyticsCookieConsentGiven() !== "yes") return;

  const raw = JSON.stringify({ ...data, deferredAt: Date.now() });
  safeSessionStorage.setItem(key, raw);
  if (safeSessionStorage.getItem(key) === raw) {
    unsavedConversions.delete(key);
  } else {
    unsavedConversions.set(key, raw);
  }
}

/** Returns a cleanup function, so that it can be used as an effect. */
export function trackDeferredConversion<T>(
  key: string,
  isDue: (data: T) => boolean,
  track: (data: T) => void
) {
  const trackWhenReady = () => {
    const data = readConversion<T>(key);
    const dueData = data && isDue(data) ? data : null;
    // After a full page load the X base tag defines twq later than this runs
    if (dueData && typeof window.twq !== "function") return;

    window.clearInterval(interval);
    if (dueData) {
      clearConversion(key);
      track(dueData);
    }
  };
  const interval = window.setInterval(trackWhenReady, PIXEL_CHECK_INTERVAL_MS);
  trackWhenReady();
  return () => window.clearInterval(interval);
}

function readConversion<T>(key: string): T | null {
  const raw = unsavedConversions.get(key) ?? safeSessionStorage.getItem(key);
  if (!raw) return null;

  try {
    const data = JSON.parse(raw);
    if (
      getAnalyticsCookieConsentGiven() === "yes" &&
      Date.now() - data.deferredAt <= CONVERSION_TTL_MS
    ) {
      return data;
    }
  } catch {
    // Malformed, dropped below
  }
  clearConversion(key);
  return null;
}

export function clearConversion(key: string) {
  unsavedConversions.delete(key);
  safeSessionStorage.removeItem(key);
}
