import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, jest } from "bun:test";
import { NextIntlClientProvider } from "next-intl";

import { TweetEmbed } from "..";
import messages from "../../../../../messages/en.json";

const originalFetch = globalThis.fetch;

function renderTweet(response: Response) {
  globalThis.fetch = jest.fn(async () => response) as unknown as typeof fetch;
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <TweetEmbed id="2108983104178213096" />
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
          createdAt: "2026-10-10T18:08:49.704Z",
        },
      })
    );

    expect(await findPostLink()).toHaveAttribute(
      "href",
      "https://x.com/i/status/2108983104178213096"
    );
    expect(screen.getByText("Artem Zholus")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "t.co/a" })).toHaveAttribute(
      "href",
      "https://t.co/a"
    );
    expect(screen.getByText("Oct 10, 2026")).toBeInTheDocument();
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
