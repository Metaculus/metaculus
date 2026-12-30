import { beforeEach, expect, it, spyOn } from "bun:test";

import { Post } from "@/types/post";
import { CurrentUser } from "@/types/users";
import { safeSessionStorage } from "@/utils/core/storage";

import {
  clearDeferredConversions,
  deferAccountSignup,
  deferFirstTournamentForecasts,
  trackDeferredAccountSignup,
  trackDeferredFirstTournamentForecasts,
} from "../analytics";

const callbackUrl = "/auth/email/?user_id=1&token=one-time-token";
let pushedFrom: string[] = [];

function userWith(method: string) {
  return { metadata: { signup_details: { method } } } as CurrentUser;
}

beforeEach(() => {
  window.history.replaceState(null, "", callbackUrl);
  window.localStorage.setItem("analytic_cookies_consent", "yes");
  window.sessionStorage.clear();
  window.twq = () => {};
  pushedFrom = [];
  window.dataLayer = [];
  const dataLayer = window.dataLayer;
  const push = dataLayer.push.bind(dataLayer);
  dataLayer.push = (...entries) => {
    pushedFrom.push(...entries.map(() => window.location.href));
    return push(...entries);
  };
});

it("sends account_signup once, only after leaving the callback URL", () => {
  const user = userWith("email_link");
  deferAccountSignup();
  trackDeferredAccountSignup(user);
  expect(window.dataLayer).toEqual([]);

  window.history.pushState(null, "", "/questions/1/?event=emailLinkConfirmed");
  trackDeferredAccountSignup(null);
  expect(window.dataLayer).toEqual([]);

  trackDeferredAccountSignup(user);
  trackDeferredAccountSignup(user);
  expect(window.dataLayer).toEqual([{ event: "account_signup" }]);
  expect(pushedFrom).toHaveLength(1);
  expect(pushedFrom[0]).not.toContain("token");
});

it.each(["sessionStorage", "memory"])(
  "discards both conversions from %s on logout",
  (storage) => {
    const destination = "/questions/1/";
    const projects = {
      tournament: [{ id: 42, slug: "cup" }],
    } as Post["projects"];
    window.sessionStorage.setItem("unrelated", "keep");
    const write =
      storage === "memory"
        ? spyOn(safeSessionStorage, "setItem").mockImplementation(() => {})
        : null;
    try {
      deferAccountSignup();
      deferFirstTournamentForecasts([42], destination);
      clearDeferredConversions();

      window.history.pushState(null, "", destination);
      trackDeferredAccountSignup(userWith("google-oauth2"));
      trackDeferredFirstTournamentForecasts(projects);
      expect(window.dataLayer).toEqual([]);
      expect(window.sessionStorage.getItem("unrelated")).toBe("keep");
    } finally {
      write?.mockRestore();
    }
  }
);

it("skips password signups, which are tracked on form submit", () => {
  deferAccountSignup();
  window.history.pushState(null, "", "/questions/1/");
  trackDeferredAccountSignup(userWith("password"));

  expect(window.dataLayer).toEqual([]);
});

it("sends nothing without analytics consent", () => {
  window.localStorage.setItem("analytic_cookies_consent", "no");

  deferAccountSignup();
  window.history.pushState(null, "", "/questions/1/");
  trackDeferredAccountSignup(userWith("email_link"));

  expect(window.dataLayer).toEqual([]);
});
