import { beforeEach, expect, it } from "bun:test";

import { trackAccountSignupAfterRedirect } from "../analytics";

const callbackUrl = "/auth/email/?user_id=1&token=one-time-token";
let pushedFrom: string[] = [];

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

beforeEach(() => {
  window.history.replaceState(null, "", callbackUrl);
  window.localStorage.setItem("analytic_cookies_consent", "yes");
  pushedFrom = [];
  window.dataLayer = [];
  const dataLayer = window.dataLayer;
  const push = dataLayer.push.bind(dataLayer);
  dataLayer.push = (...entries) => {
    pushedFrom.push(...entries.map(() => window.location.href));
    return push(...entries);
  };
});

it("sends account_signup once, only after leaving the callback URL", async () => {
  trackAccountSignupAfterRedirect();
  trackAccountSignupAfterRedirect();
  await wait(250);
  expect(window.dataLayer).toEqual([]);

  window.history.pushState(null, "", "/questions/1/?event=emailLinkConfirmed");
  await wait(250);

  expect(window.dataLayer).toEqual([{ event: "account_signup" }]);
  expect(pushedFrom).toHaveLength(1);
  expect(pushedFrom[0]).not.toContain("token");
});

it("sends nothing without analytics consent", async () => {
  window.localStorage.setItem("analytic_cookies_consent", "no");

  trackAccountSignupAfterRedirect();
  window.history.pushState(null, "", "/questions/1/");
  await wait(250);

  expect(window.dataLayer).toEqual([]);
});
