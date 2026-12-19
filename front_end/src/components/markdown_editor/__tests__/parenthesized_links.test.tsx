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
