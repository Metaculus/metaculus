import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "bun:test";
import type { Link, Root } from "mdast";
import { NextIntlClientProvider } from "next-intl";

import messages from "../../../../messages/en.json";
import "./matchMedia.mock";
import InitializedMarkdownEditor from "../initialized_editor";
import { parenthesizedUrlsFromMarkdown } from "../plugins/link/parenthesized_urls";

afterEach(cleanup);

async function renderRead(markdown: string) {
  await act(async () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <InitializedMarkdownEditor markdown={markdown} mode="read" />
      </NextIntlClientProvider>
    );
  });
  const editor = screen.getByLabelText("editable markdown");
  return {
    editor,
    links: [...editor.querySelectorAll("a")].map((a) => ({
      text: a.textContent,
      href: a.getAttribute("href"),
    })),
  };
}

describe("bare URLs in parentheses", () => {
  it.each([
    [
      "Source (https://example.com)",
      "https://example.com",
      "https://example.com",
    ],
    ["Source (www.example.com)", "www.example.com", "https://www.example.com"],
    [
      "Source (see https://example.com/a?b=1)",
      "https://example.com/a?b=1",
      "https://example.com/a?b=1",
    ],
    [
      "Source (https://en.wikipedia.org/wiki/Bash_(Unix_shell))",
      "https://en.wikipedia.org/wiki/Bash_(Unix_shell)",
      "https://en.wikipedia.org/wiki/Bash_(Unix_shell)",
    ],
    [
      "Source https://example.com/a(b(c)d)e",
      "https://example.com/a(b(c)d)e",
      "https://example.com/a(b(c)d)e",
    ],
    [
      "Source (https://example.com/a(b(c)d)e)",
      "https://example.com/a(b(c)d)e",
      "https://example.com/a(b(c)d)e",
    ],
    [
      "Source ([https://example.com](https://example.com))",
      "https://example.com",
      "https://example.com",
    ],
  ])("%s", async (markdown, text, href) => {
    const { editor, links } = await renderRead(markdown);

    expect(links).toEqual([{ text, href }]);
    expect(editor.textContent).toBe(markdown.replace(/\[(.*?)\]\(.*?\)/, "$1"));
  });

  it.each([
    ["Source (https://example.com/report).", "https://example.com/report"],
    [
      "Source (https://example.com/a(b(c)d)e).",
      "https://example.com/a(b(c)d)e",
    ],
  ])("%s leaves the closing punctuation outside", async (markdown, url) => {
    const { editor, links } = await renderRead(markdown);

    expect(links).toEqual([{ text: url, href: url }]);
    expect(editor.querySelector("a")?.nextSibling?.textContent).toBe(").");
    expect(editor.textContent).toBe(markdown);
  });

  it.each([
    [
      "Source (see https://example.com/report.)",
      "https://example.com/report",
      "https://example.com/report",
      ".)",
    ],
    [
      "Source (https://example.com!)",
      "https://example.com",
      "https://example.com",
      "!)",
    ],
    [
      "Source (https://example.com/report?!) Next",
      "https://example.com/report",
      "https://example.com/report",
      "?!) Next",
    ],
    [
      "Source (https://example.com/report:) Next",
      "https://example.com/report",
      "https://example.com/report",
      ":) Next",
    ],
    [
      "Source (www.example.com/report.)",
      "www.example.com/report",
      "https://www.example.com/report",
      ".)",
    ],
    [
      "Source (https://example.com/a.b?q=what%3F&ref=a.b).",
      "https://example.com/a.b?q=what%3F&ref=a.b",
      "https://example.com/a.b?q=what%3F&ref=a.b",
      ").",
    ],
    [
      "Source ((https://example.com/report))",
      "https://example.com/report",
      "https://example.com/report",
      "))",
    ],
  ])(
    "%s keeps prose punctuation outside the link",
    async (markdown, text, href, after) => {
      const { editor, links } = await renderRead(markdown);

      expect(links).toEqual([{ text, href }]);
      expect(editor.querySelector("a")?.nextSibling?.textContent).toBe(after);
      expect(editor.textContent).toBe(markdown);
    }
  );

  it("splits adjacent parenthesized URLs", async () => {
    const markdown = "See (https://a.example.com/x)(https://b.example.com/y)";
    const { editor, links } = await renderRead(markdown);

    expect(links).toEqual([
      { text: "https://a.example.com/x", href: "https://a.example.com/x" },
      { text: "https://b.example.com/y", href: "https://b.example.com/y" },
    ]);
    expect(editor.textContent).toBe(markdown);
  });

  it("links every URL in a long run of adjacent parenthesized URLs", async () => {
    const urls = Array.from(
      { length: 40 },
      (_, i) => `https://u${i}.example.com/p${i}`
    );
    const markdown = `See (${urls.join(")(")}).`;
    const { editor, links } = await renderRead(markdown);

    expect(links).toEqual(urls.map((url) => ({ text: url, href: url })));
    expect(editor.textContent).toBe(markdown);
  });

  it("splits adjacent URLs separated by prose punctuation", async () => {
    const markdown =
      "See (https://a.example.com/a(b))!(https://b.example.com/y)?! (https://c.example.com/z).";
    const { editor, links } = await renderRead(markdown);

    expect(links).toEqual([
      {
        text: "https://a.example.com/a(b)",
        href: "https://a.example.com/a(b)",
      },
      { text: "https://b.example.com/y", href: "https://b.example.com/y" },
      { text: "https://c.example.com/z", href: "https://c.example.com/z" },
    ]);
    expect(
      [...editor.querySelectorAll("a")].map((a) => a.nextSibling?.textContent)
    ).toEqual([")!(", ")?! (", ")."]);
    expect(editor.textContent).toBe(markdown);
  });

  it.each(["code", "pre"])(
    "leaves URLs in an HTML <%s> as code",
    async (tag) => {
      const { editor, links } = await renderRead(
        `Source <${tag}>(https://example.com)</${tag}>`
      );

      expect(links).toEqual([]);
      expect(editor.querySelector(tag)?.textContent).toBe(
        "(https://example.com)"
      );
    }
  );

  it("keeps the plain bare URL auto-link", async () => {
    const { links } = await renderRead("Source https://example.com");

    expect(links).toEqual([
      { text: "https://example.com", href: "https://example.com" },
    ]);
  });

  it("does not nest a link inside an HTML anchor", async () => {
    const { links } = await renderRead(
      '<a href="https://original.example">(https://example.com)</a>'
    );

    expect(links).toEqual([
      { text: "(https://example.com)", href: "https://original.example" },
    ]);
  });

  it("leaves URLs in inline code as code", async () => {
    const { editor, links } = await renderRead(
      "Source `(https://example.com)`"
    );

    expect(links).toEqual([]);
    expect(editor.querySelector("code")?.textContent).toBe(
      "(https://example.com)"
    );
  });
});

describe("parenthesized URL import", () => {
  const link = (url: string): Link => ({
    type: "link",
    url,
    children: [{ type: "text", value: url }],
  });

  it("keeps every generated and untouched node in order", () => {
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [
            {
              type: "text",
              value: "A (https://a.example.com/x) b (https://b.example.com/y).",
            },
            {
              type: "emphasis",
              children: [
                { type: "text", value: "keep (https://c.example.com/z)" },
              ],
            },
            { type: "text", value: "plain" },
            { type: "inlineCode", value: "(https://e.example.com/v)" },
            { type: "text", value: "(https://d.example.com/w)" },
          ],
        },
      ],
    };

    [parenthesizedUrlsFromMarkdown]
      .flat()
      .forEach(({ transforms }) => transforms?.forEach((t) => t(tree)));

    expect(tree.children).toEqual([
      {
        type: "paragraph",
        children: [
          { type: "text", value: "A (" },
          link("https://a.example.com/x"),
          { type: "text", value: ") b (" },
          link("https://b.example.com/y"),
          { type: "text", value: ")." },
          {
            type: "emphasis",
            children: [
              { type: "text", value: "keep (" },
              link("https://c.example.com/z"),
              { type: "text", value: ")" },
            ],
          },
          { type: "text", value: "plain" },
          { type: "inlineCode", value: "(https://e.example.com/v)" },
          { type: "text", value: "(" },
          link("https://d.example.com/w"),
          { type: "text", value: ")" },
        ],
      },
    ]);
  });
});

describe("parenthesized URL scan", () => {
  function sweptCharacters(value: string) {
    const tree: Root = {
      type: "root",
      children: [{ type: "paragraph", children: [{ type: "text", value }] }],
    };
    const exec = RegExp.prototype.exec;
    const slice = String.prototype.slice;
    let swept = 0;
    RegExp.prototype.exec = function (this: RegExp, input: string) {
      const from = this.global || this.sticky ? this.lastIndex : 0;
      const match = exec.call(this, input);
      if (match) swept += match.index + match[0].length - from;
      else swept += this.sticky ? 1 : input.length - from;
      return match;
    };
    String.prototype.slice = function (this: string, ...args) {
      const result = slice.apply(this, args);
      swept += result.length;
      return result;
    };
    try {
      [parenthesizedUrlsFromMarkdown]
        .flat()
        .forEach(({ transforms }) => transforms?.forEach((t) => t(tree)));
    } finally {
      RegExp.prototype.exec = exec;
      String.prototype.slice = slice;
    }
    return swept;
  }

  const urls = (n: number) =>
    Array.from({ length: n }, (_, i) => `https://u${i}.example.com/p${i}`);

  it.each([
    ["adjacent", (n: number) => `See (${urls(n).join(")(")}).`],
    ["spaced", (n: number) => `See (${urls(n).join(") (")}).`],
    [
      "punctuated",
      (n: number) => `See (${urls(n).join(")(")}` + "!".repeat(n) + ")",
    ],
    [
      "skipped",
      (n: number) =>
        urls(n)
          .map((url, i) => (i % 2 ? `(${url}!y` : `x${url}`))
          .join(" "),
    ],
  ])(
    "visits each character of %s URLs a bounded number of times",
    (_, make) => {
      const value = make(400);

      expect(sweptCharacters(value)).toBeLessThan(4 * value.length);
    }
  );
});
