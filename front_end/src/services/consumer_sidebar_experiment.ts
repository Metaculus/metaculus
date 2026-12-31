import "server-only";

import { NextRequest, NextResponse } from "next/server";

import {
  AUTOTRANSLATION_COOKIE_NAME,
  CONSUMER_SIDEBAR_COOKIE_MAX_AGE,
  CONSUMER_SIDEBAR_COOKIE_NAME,
  CONSUMER_SIDEBAR_FLAG_KEY,
  CONSUMER_SIDEBAR_VARIANTS,
  ConsumerSidebarAssignment,
  ConsumerSidebarVariant,
  parseAssignment,
  serializeAssignment,
  SUBSCRIBE_CAPTURE_COOKIE_NAME,
} from "@/constants/experiments";
import { AuthCookieReader } from "@/services/auth_tokens";
import {
  getPostHogDistinctIdFromCookie,
  isBotUserAgent,
} from "@/services/autotranslation_experiment";
import { getFeatureFlagVariantForDistinctId } from "@/utils/posthog.server";
import { getPublicSettings } from "@/utils/public_settings.server";

export function isConsumerSidebarVariant(
  value: unknown
): value is ConsumerSidebarVariant {
  return CONSUMER_SIDEBAR_VARIANTS.includes(value as ConsumerSidebarVariant);
}

/**
 * The identity every enrollment made on this request should use, so one
 * visitor never carries two distinct_ids: the PostHog cookie id, then the id
 * pinned by any experiment cookie, then a freshly minted device id.
 */
export function getSharedExperimentDistinctId(request: NextRequest): string {
  const { PUBLIC_POSTHOG_KEY } = getPublicSettings();

  return (
    getPostHogDistinctIdFromCookie(request, PUBLIC_POSTHOG_KEY) ??
    parseAssignment(request.cookies.get(AUTOTRANSLATION_COOKIE_NAME)?.value)
      ?.distinctId ??
    parseAssignment(request.cookies.get(SUBSCRIBE_CAPTURE_COOKIE_NAME)?.value)
      ?.distinctId ??
    parseAssignment(
      request.cookies.get(CONSUMER_SIDEBAR_COOKIE_NAME)?.value,
      CONSUMER_SIDEBAR_VARIANTS
    )?.distinctId ??
    crypto.randomUUID()
  );
}

export function setConsumerSidebarCookieInResponse(
  response: NextResponse,
  assignment: ConsumerSidebarAssignment
): void {
  response.cookies.set(
    CONSUMER_SIDEBAR_COOKIE_NAME,
    serializeAssignment(assignment),
    {
      maxAge: CONSUMER_SIDEBAR_COOKIE_MAX_AGE,
      // Readable by the PostHog provider, which bootstraps from it client-side
      httpOnly: false,
      secure: true,
      sameSite: "lax",
      path: "/",
    }
  );
}

/**
 * Enrolls eligible anonymous document requests into the consumer sidebar
 * experiment. Returns null when ineligible, already enrolled, or when flag
 * evaluation fails (fail open: today's sidebar is served and enrollment is
 * retried on the next visit).
 *
 * Enrollment is site-wide rather than feed-only because most visitors reach
 * the feed by client-side navigation, which the middleware never enrolls.
 * Exposure is registered separately, on the feed itself.
 */
export async function getConsumerSidebarEnrollment(
  request: NextRequest,
  requestAuth: AuthCookieReader,
  isDocumentRequest: boolean,
  distinctId: string
): Promise<ConsumerSidebarAssignment | null> {
  const { PUBLIC_AUTHENTICATION_REQUIRED } = getPublicSettings();

  if (
    PUBLIC_AUTHENTICATION_REQUIRED ||
    !isDocumentRequest ||
    requestAuth.hasAuthSession() ||
    isBotUserAgent(request.headers.get("user-agent") ?? "") ||
    parseAssignment(
      request.cookies.get(CONSUMER_SIDEBAR_COOKIE_NAME)?.value,
      CONSUMER_SIDEBAR_VARIANTS
    )
  ) {
    return null;
  }

  const variant = await getFeatureFlagVariantForDistinctId(
    CONSUMER_SIDEBAR_FLAG_KEY,
    distinctId
  );
  if (!isConsumerSidebarVariant(variant)) {
    return null;
  }

  return { distinctId, variant };
}
