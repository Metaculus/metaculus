import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it, jest } from "bun:test";

import { beforeSentryAlertSend } from "@/utils/core/errors";
import { withServerActionChallenge } from "@/utils/server_action_fetch";

const ACTION: RequestInit = {
  method: "POST",
  headers: { "next-action": "abc" },
  body: "[1]",
};

const challenge = () =>
  new Response("<html></html>", {
    status: 403,
    headers: {
      "content-type": "text/html; charset=UTF-8",
      "cf-mitigated": "challenge",
      "cf-ray": "ray-1",
    },
  });
const actionResult = () =>
  new Response("0:{}", { headers: { "content-type": "text/x-component" } });

const setup = (responses: Response[], isSolved = true) => {
  const baseFetch = jest.fn(async () => responses.shift() as Response);
  const solveChallenge = jest.fn(async () => isSolved);
  const wrapped = withServerActionChallenge(
    baseFetch as unknown as typeof fetch,
    solveChallenge
  );
  return { baseFetch, solveChallenge, wrapped };
};

describe("withServerActionChallenge", () => {
  it("sends the same action again once the challenge is solved", async () => {
    const result = actionResult();
    const { baseFetch, wrapped } = setup([challenge(), result]);

    expect(await wrapped("/questions/", ACTION)).toBe(result);
    expect(baseFetch.mock.calls as unknown[]).toEqual([
      ["/questions/", ACTION],
      ["/questions/", ACTION],
    ]);
  });

  it("retries only once", async () => {
    const { baseFetch, solveChallenge, wrapped } = setup([
      challenge(),
      challenge(),
    ]);

    await expect(wrapped("/", ACTION)).rejects.toThrow(
      "An unexpected response was received from the server."
    );
    expect(baseFetch).toHaveBeenCalledTimes(2);
    expect(solveChallenge).toHaveBeenCalledTimes(1);
  });

  it("does not retry an unsolved challenge", async () => {
    const { baseFetch, wrapped } = setup([challenge()], false);

    await expect(wrapped("/", ACTION)).rejects.toThrow();
    expect(baseFetch).toHaveBeenCalledTimes(1);
  });

  it("does not resend an action that failed without a challenge", async () => {
    const { baseFetch, solveChallenge, wrapped } = setup([
      new Response("<html></html>", {
        status: 504,
        headers: { "content-type": "text/html" },
      }),
    ]);

    await expect(wrapped("/", ACTION)).rejects.toThrow();
    expect(baseFetch).toHaveBeenCalledTimes(1);
    expect(solveChallenge).not.toHaveBeenCalled();
  });

  it.each([
    ["redirect", 303, { "x-action-redirect": "/;push" }],
    ["unknown action", 404, { "x-nextjs-action-not-found": "1" }],
    ["plain text error", 413, { "content-type": "text/plain" }],
  ])("leaves a %s response to Next", async (_, status, headers) => {
    const response = new Response(null, {
      status,
      headers: headers as Record<string, string>,
    });
    const { wrapped } = setup([response]);

    expect(await wrapped("/", ACTION)).toBe(response);
  });

  it("ignores requests that are not server actions", async () => {
    const response = challenge();
    const { solveChallenge, wrapped } = setup([response]);

    expect(await wrapped("/api-proxy/posts/")).toBe(response);
    expect(solveChallenge).not.toHaveBeenCalled();
  });

  it("reports the response details to Sentry", async () => {
    const { wrapped } = setup([challenge()], false);
    const error = await wrapped("/", ACTION).catch((err: unknown) => err);

    expect((error as Error).name).toBe("Error");
    const event = beforeSentryAlertSend({} as ErrorEvent, {
      originalException: error,
    });

    expect(event).toEqual({
      contexts: {
        server_action_response: {
          status: 403,
          contentType: "text/html; charset=UTF-8",
          cfMitigated: "challenge",
          cfRay: "ray-1",
        },
      },
      tags: {
        "server_action.status": 403,
        "server_action.cf_mitigated": "challenge",
      },
    } as unknown as ErrorEvent);
  });
});
