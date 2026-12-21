import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "bun:test";
import { NextIntlClientProvider } from "next-intl";

import messages from "../../../../messages/en.json";
import "./matchMedia.mock";
import InitializedMarkdownEditor from "../initialized_editor";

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
