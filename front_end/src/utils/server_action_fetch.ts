import { UnexpectedActionResponseError } from "@/utils/core/errors";

const isServerAction = (init?: RequestInit) =>
  new Headers(init?.headers).has("next-action");

const isChallenge = (response: Response) =>
  response.headers.get("cf-mitigated") === "challenge";

// Mirrors the checks in Next's server-action-reducer, which would otherwise
// throw a generic error that says nothing about the response.
const isReadableByNext = ({ headers, status }: Response) => {
  const contentType = headers.get("content-type");

  return (
    !!contentType?.startsWith("text/x-component") ||
    headers.has("x-action-redirect") ||
    headers.has("x-nextjs-action-not-found") ||
    (status >= 400 && contentType === "text/plain")
  );
};

/**
 * Wraps `fetch` so server actions survive a Cloudflare challenge, which a
 * background request can't display. Other requests pass through untouched.
 */
export function withServerActionChallenge(
  baseFetch: typeof fetch,
  solveChallenge: () => Promise<boolean>
) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!isServerAction(init)) {
      return baseFetch(input, init);
    }

    let response = await baseFetch(input, init);

    // Cloudflare answered instead of the app, so the action has not run yet
    // and sending it again can't apply it twice.
    if (isChallenge(response) && (await solveChallenge())) {
      response = await baseFetch(input, init);
    }

    if (!isReadableByNext(response)) {
      throw new UnexpectedActionResponseError(response);
    }

    return response;
  };
}
