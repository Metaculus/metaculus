import { sendGAEvent } from "@next/third-parties/google";
import posthog from "posthog-js";

import { bwTrackPredictionIfConsent } from "@/app/(campaigns-registration)/(bridgewater)/utils/pixel-apis";
import { getAnalyticsCookieConsentGiven } from "@/app/(main)/components/cookies_banner";
import { Post, PostWithForecasts } from "@/types/post";
import {
  QuestionWithMultipleChoiceForecasts,
  QuestionWithNumericForecasts,
} from "@/types/question";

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

const REDIRECT_CHECK_INTERVAL_MS = 100;
const REDIRECT_CHECK_ATTEMPTS = 300;
let isSignupAfterRedirectPending = false;

// Auth callback URLs carry one-time credentials, and the pixel reports the page
// URL with each event, so wait until the client-side redirect has left the page.
export function trackAccountSignupAfterRedirect() {
  if (isSignupAfterRedirectPending) return;
  isSignupAfterRedirectPending = true;

  const callbackPath = window.location.pathname;
  let attempts = 0;
  const interval = window.setInterval(() => {
    const hasLeftCallback = window.location.pathname !== callbackPath;
    if (hasLeftCallback) {
      trackAccountSignup();
    }
    if (hasLeftCallback || ++attempts >= REDIRECT_CHECK_ATTEMPTS) {
      window.clearInterval(interval);
      isSignupAfterRedirectPending = false;
    }
  }, REDIRECT_CHECK_INTERVAL_MS);
}

export function trackTournamentRegistration(tournament: string) {
  pushDataLayerEvent({ event: "tournament_registration", tournament });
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
