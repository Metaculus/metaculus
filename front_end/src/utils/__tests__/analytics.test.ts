import { beforeEach, expect, it } from "bun:test";

import { CurrentUser } from "@/types/users";

import { deferAccountSignup, trackDeferredAccountSignup } from "../analytics";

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
