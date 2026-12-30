import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, jest } from "bun:test";
import { NextIntlClientProvider } from "next-intl";

import { TweetEmbed } from "..";
import messages from "../../../../../messages/en.json";

const ID = "2108983104178213096";
const HOUR_MS = 60 * 60 * 1000;

const originalFetch = globalThis.fetch;

function renderTweet(response: Response, client = new QueryClient()) {
  globalThis.fetch = jest.fn(async () => response) as unknown as typeof fetch;
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <TweetEmbed id={ID} />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const findPostLink = () =>
  screen.findByRole("link", { name: messages.viewPostOnX });

describe("TweetEmbed", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("shows the preview when there is no full tweet", async () => {
    renderTweet(
      Response.json({
        data: null,
        preview: {
          authorName: "Artem Zholus",
          authorHandle: "artemZholus",
          segments: [
            { text: "Code: " },
            { text: "t.co/a", href: "https://t.co/a" },
          ],
          // Local time, because the card shows the date in the reader's timezone
          createdAt: new Date(2026, 9, 10, 12).toISOString(),
        },
      })
    );

    expect(await findPostLink()).toHaveAttribute(
      "href",
      `https://x.com/i/status/${ID}`
    );
    expect(screen.getByText("Artem Zholus")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "t.co/a" })).toHaveAttribute(
      "href",
      "https://t.co/a"
    );
    expect(screen.getByText("Oct 10, 2026")).toBeInTheDocument();
  });

  it.each([
    ["keeps a recent preview", 0.5, 0],
    ["looks up an hour-old preview again", 1.5, 1],
  ])("%s", async (_, ageInHours, lookups) => {
    const client = new QueryClient();
    client.setQueryData(
      ["tweet", ID],
      {
        data: null,
        preview: {
          authorName: "Artem Zholus",
          authorHandle: "artemZholus",
          segments: [],
          createdAt: null,
        },
      },
      { updatedAt: Date.now() - ageInHours * HOUR_MS }
    );

    renderTweet(Response.json({ data: null }, { status: 404 }), client);

    expect(await findPostLink()).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledTimes(lookups);
  });

  it("links to the post when X can't be reached", async () => {
    renderTweet(Response.json({ error: "Forbidden." }, { status: 502 }));

    expect(await findPostLink()).toBeInTheDocument();
    expect(screen.queryByText("Tweet not found")).toBeNull();
  });

  it("says so when the post doesn't exist", async () => {
    renderTweet(Response.json({ data: null }, { status: 404 }));

    expect(await screen.findByText("Tweet not found")).toBeInTheDocument();
  });
});
