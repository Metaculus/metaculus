import "server-only";

import { cookies, headers } from "next/headers";

import {
  CONSUMER_SIDEBAR_COOKIE_NAME,
  CONSUMER_SIDEBAR_FLAG_KEY,
  CONSUMER_SIDEBAR_HEADER,
  CONSUMER_SIDEBAR_VARIANTS,
  ConsumerSidebarVariant,
  parseAssignment,
} from "@/constants/experiments";
import { AuthCookieReader } from "@/services/auth_tokens";
import { isConsumerSidebarVariant } from "@/services/consumer_sidebar_experiment";
import { CurrentUser, InterfaceType } from "@/types/users";
import { getFeatureFlagVariantForDistinctId } from "@/utils/posthog.server";

// Kept separate from consumer_sidebar_experiment.ts on purpose: that module
// is imported by the middleware (proxy.ts), and pulling next/headers into the
// middleware bundle marks unrelated static routes as dynamic at build time.

const USER_VARIANT_TTL_MS = 5 * 60 * 1000;
const USER_VARIANT_CACHE_LIMIT = 5000;
const userVariantCache = new Map<
  number,
  { variant: ConsumerSidebarVariant | null; expiresAt: number }
>();

// The feed re-renders on every filter change, so the per-user result is held
// briefly instead of asking PostHog each time. Assignment is deterministic per
// user id, so a stale entry can only be late to notice the flag changing.
async function getVariantForUser(
  userId: number
): Promise<ConsumerSidebarVariant | null> {
  const cached = userVariantCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.variant;
  }

  const result = await getFeatureFlagVariantForDistinctId(
    CONSUMER_SIDEBAR_FLAG_KEY,
    userId.toString()
  );
  const variant = isConsumerSidebarVariant(result) ? result : null;

  if (userVariantCache.size >= USER_VARIANT_CACHE_LIMIT) {
    userVariantCache.clear();
  }
  userVariantCache.set(userId, {
    variant,
    expiresAt: Date.now() + USER_VARIANT_TTL_MS,
  });
  return variant;
}

/**
 * Resolves the consumer sidebar variant for server rendering the feed.
 * Logged-in Consumer View users are evaluated by user id; anonymous visitors
 * read the middleware's enrollment (the header on the enrollment request
 * itself, the cookie on later visits). Null means not in the experiment
 * (Forecaster View, bot, flag off, or evaluation failed): serve today's
 * sidebar and register no exposure.
 */
export async function getConsumerSidebarVariantForRequest(
  user: CurrentUser | null
): Promise<ConsumerSidebarVariant | null> {
  if (user) {
    return user.interface_type === InterfaceType.ConsumerView
      ? getVariantForUser(user.id)
      : null;
  }

  const requestHeaders = await headers();
  const cookieStore = await cookies();

  // Access OR refresh token, matching the middleware's enrollment check
  if (new AuthCookieReader(cookieStore).hasAuthSession()) {
    return null;
  }

  const headerVariant = requestHeaders.get(CONSUMER_SIDEBAR_HEADER);
  if (isConsumerSidebarVariant(headerVariant)) {
    return headerVariant;
  }

  return (
    parseAssignment(
      cookieStore.get(CONSUMER_SIDEBAR_COOKIE_NAME)?.value,
      CONSUMER_SIDEBAR_VARIANTS
    )?.variant ?? null
  );
}
