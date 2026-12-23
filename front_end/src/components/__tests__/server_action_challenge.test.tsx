import type { TurnstileProps } from "@marsidev/react-turnstile";
import { act, render, screen } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  mock,
} from "bun:test";
import { NextIntlClientProvider } from "next-intl";

import PublicSettingsProvider from "@/contexts/public_settings_context";
import { PublicSettings } from "@/utils/public_settings";

import messages from "../../../messages/en.json";

let widget: TurnstileProps | null = null;
mock.module("@marsidev/react-turnstile", () => ({
  Turnstile: (props: TurnstileProps) => {
    widget = props;
    return null;
  },
}));

const { default: ServerActionChallenge } =
  await import("../server_action_challenge");

const ACTION = { method: "POST", headers: { "next-action": "abc" } };
const originalFetch = window.fetch;
const baseFetch = jest.fn();

const challenge = () =>
  new Response(null, {
    status: 403,
    headers: { "cf-mitigated": "challenge" },
  });
const actionResult = () =>
  new Response(null, { headers: { "content-type": "text/x-component" } });

const renderChallenge = (siteKey = "site-key") =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PublicSettingsProvider
        settings={{ PUBLIC_TURNSTILE_SITE_KEY: siteKey } as PublicSettings}
      >
        <ServerActionChallenge />
      </PublicSettingsProvider>
    </NextIntlClientProvider>
  );

// Wrapped in an object so awaiting this doesn't also await the action
const startAction = async () => {
  let result: Promise<unknown> = Promise.resolve();
  await act(async () => {
    result = window.fetch("/", ACTION).catch((error: unknown) => error);
  });
  return { result };
};

describe("ServerActionChallenge", () => {
  beforeEach(() => {
    widget = null;
    baseFetch.mockReset();
    window.fetch = baseFetch as unknown as typeof fetch;
  });
  afterEach(() => {
    window.fetch = originalFetch;
  });

  it("retries every waiting action after one solve", async () => {
    const [first, second] = [actionResult(), actionResult()];
    baseFetch
      .mockResolvedValueOnce(challenge())
      .mockResolvedValueOnce(challenge())
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    renderChallenge();

    let results: Promise<Response[]> = Promise.resolve([]);
    await act(async () => {
      results = Promise.all([
        window.fetch("/", ACTION),
        window.fetch("/", ACTION),
      ]);
    });
    expect(screen.queryByRole("alert")).toBeNull();

    act(() => widget?.onBeforeInteractive?.());
    expect(screen.getByRole("alert")).toHaveTextContent(
      messages.confirmHumanToContinue
    );

    await act(async () => widget?.onSuccess?.("token"));
    expect(await results).toEqual([first, second]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("fails the action when the user dismisses the challenge", async () => {
    baseFetch.mockResolvedValueOnce(challenge());
    renderChallenge();

    const { result } = await startAction();
    act(() => widget?.onBeforeInteractive?.());
    await act(async () =>
      screen.getByRole("button", { name: messages.dismiss }).click()
    );

    expect(await result).toBeInstanceOf(Error);
    expect(baseFetch).toHaveBeenCalledTimes(1);
  });

  it("fails the action when the widget never loads", async () => {
    jest.useFakeTimers();
    try {
      baseFetch.mockResolvedValueOnce(challenge());
      renderChallenge();

      const { result } = await startAction();
      await act(async () => {
        jest.advanceTimersByTime(15_000);
      });

      expect(await result).toBeInstanceOf(Error);
    } finally {
      jest.useRealTimers();
    }
  });

  it("fails right away without a Turnstile site key", async () => {
    baseFetch.mockResolvedValueOnce(challenge());
    renderChallenge("");

    const { result } = await startAction();
    expect(await result).toBeInstanceOf(Error);
    expect(widget).toBeNull();
  });

  it("restores fetch on unmount", () => {
    const { unmount } = renderChallenge();
    expect(window.fetch).not.toBe(baseFetch as unknown as typeof fetch);

    unmount();
    expect(window.fetch).toBe(baseFetch as unknown as typeof fetch);
  });
});
