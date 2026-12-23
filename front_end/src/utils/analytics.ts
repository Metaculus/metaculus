import { sendGAEvent } from "@next/third-parties/google";
import posthog from "posthog-js";

import { bwTrackPredictionIfConsent } from "@/app/(campaigns-registration)/(bridgewater)/utils/pixel-apis";
import { getAnalyticsCookieConsentGiven } from "@/app/(main)/components/cookies_banner";
import { Post, PostWithForecasts } from "@/types/post";
import {
  QuestionWithMultipleChoiceForecasts,
  QuestionWithNumericForecasts,
} from "@/types/question";
import { CurrentUser } from "@/types/users";
import {
  clearConversion,
  deferConversion,
  trackDeferredConversion,
} from "@/utils/deferred_conversions";

export function sendAnalyticsEvent(
  event: string,
  properties?: Record<string, unknown>
) {
  posthog.capture(event, properties);
  sendGAEvent("event", event, { ...properties });
}

export function trackAccountSignup() {
  pushDataLayerEvent({ event: "account_signup" });
}

const DEFERRED_SIGNUP_KEY = "deferredAccountSignup:v1";
const DEFERRED_FORECASTS_KEY = "deferredFirstForecasts:v1";

export function clearDeferredConversions() {
  clearConversion(DEFERRED_SIGNUP_KEY);
  clearConversion(DEFERRED_FORECASTS_KEY);
}

// Auth callback URLs carry one-time credentials, and the pixel reports the page
// URL with each event, so the conversion is sent from the next page.
export function deferAccountSignup() {
  deferConversion(DEFERRED_SIGNUP_KEY, {
    callbackPath: window.location.pathname,
  });
}

export function trackDeferredAccountSignup(user: CurrentUser | null) {
  return trackDeferredConversion<{ callbackPath: string }>(
    DEFERRED_SIGNUP_KEY,
    ({ callbackPath }) => !!user && window.location.pathname !== callbackPath,
    () => {
      // Password signups are tracked on form submit, older ones have no method
      const method = user?.metadata?.signup_details?.method;
      if (method && method !== "password") {
        trackAccountSignup();
      }
    }
  );
}

export function trackTournamentRegistration(tournament: string) {
  pushDataLayerEvent({ event: "tournament_registration", tournament });
}

// The backend also reports question series, indexes and communities
export function trackFirstTournamentForecasts(
  projectIds: number[],
  projects: Post["projects"]
) {
  projects?.tournament?.forEach(({ id, slug }) => {
    if (projectIds.includes(id)) {
      trackTournamentRegistration(slug || String(id));
    }
  });
}

type DeferredForecasts = { projectIds: number[]; destination: string };

// Auth callbacks don't know the project types, so the question page they
// redirect to sends the conversion.
export function deferFirstTournamentForecasts(
  projectIds: number[],
  redirectUrl: string
) {
  if (!projectIds.length) return;

  deferConversion(DEFERRED_FORECASTS_KEY, {
    projectIds,
    destination: new URL(redirectUrl, window.location.origin).pathname,
  });
}

export function trackDeferredFirstTournamentForecasts(
  projects: Post["projects"]
) {
  return trackDeferredConversion<DeferredForecasts>(
    DEFERRED_FORECASTS_KEY,
    ({ projectIds, destination }) =>
      Array.isArray(projectIds) && window.location.pathname === destination,
    ({ projectIds }) => trackFirstTournamentForecasts(projectIds, projects)
  );
}

export function trackNewsletterSubscription(newsletter = "general") {
  pushDataLayerEvent({ event: "newsletter_subscription", newsletter });
}

function pushDataLayerEvent(
  event: { event: string } & Record<string, unknown>
) {
  if (getAnalyticsCookieConsentGiven() !== "yes") {
    return;
  }

  window.dataLayer ??= [];
  window.dataLayer.push(event);
}

export function sendConditionalPredictEvent(
  projects: Post["projects"],
  alreadyPredicted: boolean,
  hideCP: boolean
) {
  const projectId = projects?.default_project?.id;
  const tournamentIds = projects?.tournament?.map((t) => t.id);

  bwTrackPredictionIfConsent();

  if (!alreadyPredicted) {
    posthog.capture("predict", {
      event_category: "conditional",
      event_label: [
        !!projects?.tournament || !!projects?.question_series
          ? "tournamentPrediction"
          : null,
        hideCP ? "CPhidden" : null,
      ].filter(Boolean),
      project_id: projectId,
      tournament_ids: tournamentIds,
    });
    sendGAEvent("event", "predict", {
      event_category: "conditional",
      event_label: [
        !!projects?.tournament || !!projects?.question_series
          ? "tournamentPrediction"
          : null,
        hideCP ? "CPhidden" : null,
      ].filter(Boolean),
      project_id: projectId,
      tournament_ids: tournamentIds,
    });
  } else {
    posthog.capture("predictionUpdated", {
      event_category: "conditional",
    });
    sendGAEvent("event", "predictionUpdated", {
      event_category: "conditional",
    });
  }
}

export function sendPredictEvent(
  post: PostWithForecasts,
  question: QuestionWithNumericForecasts | QuestionWithMultipleChoiceForecasts,
  hideCP: boolean
) {
  const alreadyPredicted = question.my_forecasts?.latest;
  const projectId = post.projects?.default_project?.id;
  const tournamentIds = post.projects?.tournament?.map((t) => t.id);

  bwTrackPredictionIfConsent();

  if (!alreadyPredicted) {
    posthog.capture("predict", {
      event_category: question.type,
      event_label: [
        !!post.projects?.tournament || !!post.projects?.question_series
          ? "tournamentPrediction"
          : null,
        hideCP ? "CPhidden" : null,
      ].filter(Boolean),
      project_id: projectId,
      tournament_ids: tournamentIds,
    });
    sendGAEvent("event", "predict", {
      event_category: question.type,
      event_label: [
        !!post.projects?.tournament || !!post.projects?.question_series
          ? "tournamentPrediction"
          : null,
        hideCP ? "CPhidden" : null,
      ].filter(Boolean),
      project_id: projectId,
      tournament_ids: tournamentIds,
    });
  } else {
    posthog.capture("predictionUpdated", {
      event_category: question.type,
    });
    sendGAEvent("event", "predictionUpdated", {
      event_category: question.type,
    });
  }
}
