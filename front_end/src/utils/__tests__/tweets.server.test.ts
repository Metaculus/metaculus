import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";

import { getTweet, parseOembedHtml } from "../tweets.server";

const ID = "2108983104178213096";

const OEMBED = {
  author_name: "Artem Zholus",
  author_url: "https://x.com/artemZholus",
  html:
    '<blockquote class="twitter-tweet"><p lang="en" dir="ltr">' +
    "Introducing RoboJEPA &amp; friends.<br><br>Code: " +
    '<a href="https://t.co/Dk9zq7zN1k">https://t.co/Dk9zq7zN1k</a> ' +
    '<a href="https://t.co/HVb4W0Ahkg">pic.twitter.com/HVb4W0Ahkg</a></p>' +
    "&mdash; Artem Zholus (@artemZholus) " +
    `<a href="https://x.com/artemZholus/status/${ID}">October 10, 2026</a></blockquote>`,
};

const forbidden = () => Response.json({ error: "Forbidden." }, { status: 403 });

describe("getTweet", () => {
  const fetchMock = jest.fn();
  const originalFetch = globalThis.fetch;

  const mockX = (syndication: () => Response, oembed: () => Response) =>
    fetchMock.mockImplementation(async (url: string) =>
      new URL(url).hostname === "publish.x.com" ? oembed() : syndication()
    );

  beforeEach(() => {
    fetchMock.mockReset();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("uses the full tweet when X returns it", async () => {
    mockX(
      () => Response.json({ __typename: "Tweet", entities: {} }),
      forbidden
    );

    const tweet = await getTweet(ID);

    expect(tweet?.data?.entities).toEqual({
      hashtags: [],
      urls: [],
      user_mentions: [],
      symbols: [],
    });
    expect(tweet?.preview).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["refuses the lookup", forbidden],
    ["answers with an HTML error", () => new Response("<h1>", { status: 500 })],
    [
      "can't be reached",
      () => {
        throw new TypeError("fetch failed");
      },
    ],
  ])("falls back to oEmbed when X %s", async (_, syndication) => {
    mockX(syndication, () => Response.json(OEMBED));

    expect(await getTweet(ID)).toEqual({
      data: null,
      preview: {
        authorName: "Artem Zholus",
        authorHandle: "artemZholus",
        segments: [
          { text: "Introducing RoboJEPA & friends." },
          { text: "\n" },
          { text: "\n" },
          { text: "Code: " },
          {
            text: "https://t.co/Dk9zq7zN1k",
            href: "https://t.co/Dk9zq7zN1k",
          },
        ],
        createdAt: "2026-10-10T18:08:49.704Z",
      },
    });
  });

  it("has no date for posts from before IDs contained one", async () => {
    mockX(forbidden, () => Response.json(OEMBED));

    expect((await getTweet("20"))?.preview?.createdAt).toBeNull();
  });

  it("returns null when the post doesn't exist", async () => {
    const notFound = () => new Response("<html>", { status: 404 });

    mockX(notFound, () => Response.json(OEMBED));
    expect(await getTweet(ID)).toBeNull();

    mockX(forbidden, notFound);
    expect(await getTweet(ID)).toBeNull();
  });

  it.each([
    ["fails", forbidden],
    ["returns something else", () => Response.json({ html: null })],
  ])(
    "throws when oEmbed %s, so the failure isn't cached",
    async (_, oembed) => {
      mockX(forbidden, oembed);

      await expect(getTweet(ID)).rejects.toThrow();
    }
  );
});

describe("parseOembedHtml", () => {
  it("keeps only text and https links", () => {
    expect(
      parseOembedHtml(
        '<blockquote><p>Hi <img src=x onerror="alert(1)"><b>bold</b> ' +
          '<a href="javascript:alert(1)">bad</a> <a href="https://x.com/a">@a</a></p></blockquote>'
      )
    ).toEqual([
      { text: "Hi " },
      { text: "" },
      { text: "bold" },
      { text: " " },
      { text: "bad" },
      { text: " " },
      { text: "@a", href: "https://x.com/a" },
    ]);
  });

  it("returns nothing for a post with only media, or unknown HTML", () => {
    expect(
      parseOembedHtml(
        '<blockquote><p><a href="https://t.co/a">pic.twitter.com/a</a></p></blockquote>'
      )
    ).toEqual([]);
    expect(parseOembedHtml("<div>changed</div>")).toEqual([]);
  });
});
