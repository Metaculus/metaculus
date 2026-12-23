import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "bun:test";
import {
  $getRoot,
  $getSelection,
  $isRangeSelection,
  type LexicalEditor,
} from "lexical";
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

  it("does not link part of a URL that inline Markdown splits", async () => {
    const { editor, links } = await renderRead(
      "(https://github.com/a/b/blob/main/__init__.py)"
    );

    expect(links).toEqual([]);
    expect(editor.textContent).toBe(
      "(https://github.com/a/b/blob/main/init.py)"
    );
  });

  it.each([
    "*(https://example.com/a*b)",
    "<b>(https://example.com/a</b>/c)",
    "**x *(https://example.com/a***b)",
  ])(
    "does not link part of a URL that continues after %s",
    async (markdown) => {
      const { links } = await renderRead(markdown);

      expect(links).toEqual([]);
    }
  );

  it.each([
    "*(https://example.com/a)* then prose",
    "*(https://example.com/a* then prose)",
    "*(https://example.com/a*\n\nNext paragraph",
  ])("links the complete URL inside the emphasis in %j", async (markdown) => {
    const { links } = await renderRead(markdown);

    expect(links).toEqual([
      { text: "https://example.com/a", href: "https://example.com/a" },
    ]);
  });

  it.each([
    "(https://example.com/x  \nNext",
    "(https://example.com/x<br />Next",
  ])("links an unclosed URL at the end of a line in %j", async (markdown) => {
    const { links } = await renderRead(markdown);

    expect(links).toEqual([
      { text: "https://example.com/x", href: "https://example.com/x" },
    ]);
  });

  it("keeps the trailing dot of a bare URL", async () => {
    const url = "https://en.wikipedia.org/wiki/Martin_Luther_King_Jr.";
    const { links } = await renderRead(`See ${url}`);

    expect(links).toEqual([{ text: url, href: url }]);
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

describe("bare emails", () => {
  const longest = `${"a".repeat(64)}@example.com`;

  it.each([
    [
      "Contact first.last+tag@mail.example.com.",
      ["first.last+tag@mail.example.com"],
    ],
    ["a@example.com, b@example.org", ["a@example.com", "b@example.org"]],
    ['Contact "first last"@example.com', ['"first last"@example.com']],
    [`Contact ${longest}`, [longest]],
    [`Contact a${longest}`, []],
  ])("links the emails in %s", async (markdown, emails) => {
    const { editor, links } = await renderRead(markdown);

    expect(links.map(({ text }) => text)).toEqual(emails);
    expect(editor.textContent).toBe(markdown);
  });
});

describe("URLs after a rejected candidate", () => {
  it.each([
    [
      "a start glued to a word",
      "See xhttps://a.example.com/x)(https://b.example.com/y)",
      ["https://b.example.com/y"],
    ],
    [
      "a path with no valid end",
      'See (https://a.example.com/x(https://b.example.com/y)"',
      ["https://b.example.com/y"],
    ],
    [
      "a host pattern that reaches into the next URL",
      "See xhttps://1.2.3.4)(www.b.example.com/y)",
      ["www.b.example.com/y"],
    ],
    [
      "alternating candidates",
      "xhttps://a.example.com/1)(https://b.example.com/2)xhttps://c.example.com/3)(https://d.example.com/4)",
      ["https://b.example.com/2", "https://d.example.com/4"],
    ],
    [
      "a www host inside a rejected URL",
      "See xhttps://foo.www.example.com/x)",
      [],
    ],
    [
      "a bare URL with balanced parentheses",
      "See https://a.example.com/x(https://b.example.com/y)",
      ["https://a.example.com/x(https://b.example.com/y)"],
    ],
  ])("handles %s", async (_, markdown, texts) => {
    const { editor, links } = await renderRead(markdown);

    expect(links).toEqual(
      texts.map((text) => ({
        text,
        href: text.startsWith("www.") ? `https://${text}` : text,
      }))
    );
    expect(editor.textContent).toBe(markdown);
  });
});

describe("Rich Text saves", () => {
  const original = {
    ResizeObserver: globalThis.ResizeObserver,
    CustomEvent: globalThis.CustomEvent,
  };

  // The link popover opens while the caret is in a link; jsdom lacks its globals.
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    globalThis.CustomEvent = window.CustomEvent;
  });
  afterAll(() => {
    Object.assign(globalThis, original);
  });

  async function typeInto(markdown: string, text: string) {
    let saved = "";
    await act(async () => {
      render(
        <NextIntlClientProvider locale="en" messages={messages}>
          <InitializedMarkdownEditor
            markdown={markdown}
            mode="write"
            onChange={(value) => {
              saved = value;
            }}
          />
        </NextIntlClientProvider>
      );
    });
    const root = screen.getByLabelText("editable markdown") as HTMLElement & {
      __lexicalEditor: LexicalEditor;
    };
    const update = (fn: () => void) =>
      act(async () => root.__lexicalEditor.update(fn, { discrete: true }));

    await update(() => {
      $getRoot().selectEnd();
    });
    for (const char of text) {
      await update(() => {
        const selection = $getSelection();
        if ($isRangeSelection(selection)) selection.insertText(char);
      });
    }
    return () => saved;
  }

  it.each([
    ["(see https://example.com/x).", "https://example.com/x", ")."],
    ["(see https://example.com/x):", "https://example.com/x", "):"],
    ["(see https://example.com/x)?", "https://example.com/x", ")?"],
    ["(see https://example.com/x:).", "https://example.com/x", ":)."],
    ["((see https://example.com/x)).", "https://example.com/x", "))."],
    [
      "(see https://example.com/a(b(c)d)e).",
      "https://example.com/a(b(c)d)e",
      ").",
    ],
    ["(see https://example.com/a.b?q).", "https://example.com/a.b?q", ")."],
  ])("keeps %s intact when typed and when edited", async (text, url, after) => {
    const typed = await typeInto("", text);
    await waitFor(() => expect(typed()).toBe(text));
    cleanup();

    const edited = await typeInto(text, " z");
    await waitFor(() => expect(edited()).toBe(`${text} z`));
    cleanup();

    for (const [saved, rest] of [
      [typed(), after],
      [edited(), `${after} z`],
    ] as const) {
      const { editor, links } = await renderRead(saved);
      expect(links).toEqual([{ text: url, href: url }]);
      expect(editor.querySelector("a")?.nextSibling?.textContent).toBe(rest);
      cleanup();
    }
  });

  it.each([
    [
      "See https://example.com/x?",
      "See [https://example.com/x?](https://example.com/x?)",
    ],
    [
      "See https://example.com/x:",
      "See [https://example.com/x:](https://example.com/x:)",
    ],
  ])("still links the bare URL in %s", async (text, expected) => {
    const typed = await typeInto("", text);
    await waitFor(() => expect(typed()).toBe(expected));
    cleanup();

    const edited = await typeInto(text, " z");
    await waitFor(() => expect(edited()).toBe(`${expected} z`));
  });

  it.each([
    [
      "See https://en.wikipedia.org/wiki/Martin_Luther_King_Jr.",
      "See [https://en.wikipedia.org/wiki/Martin\\_Luther\\_King\\_Jr.](https://en.wikipedia.org/wiki/Martin_Luther_King_Jr.) z",
    ],
    [
      "See https://example.com/file.{png,jpg}",
      "See https://example.com/file.{png,jpg} z",
    ],
  ])("does not shorten the URL when editing %s", async (text, expected) => {
    const edited = await typeInto(text, " z");
    await waitFor(() => expect(edited()).toBe(expected));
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
  function sweptCharacters(text: string) {
    const exec = RegExp.prototype.exec;
    const slice = String.prototype.slice;
    let swept = 0;
    // Counts value[i] reads too, so plain loops can't hide a rescan.
    const value = new Proxy(new String(text), {
      get(_target, key) {
        if (typeof key === "string" && !Number.isNaN(Number(key))) {
          swept++;
          return text[Number(key)];
        }
        const member: unknown = Reflect.get(Object(text), key, text);
        return typeof member === "function" ? member.bind(text) : member;
      },
    }) as unknown as string;
    const tree: Root = {
      type: "root",
      children: [{ type: "paragraph", children: [{ type: "text", value }] }],
    };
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
    [
      "adjacent alternating",
      (n: number) =>
        urls(n)
          .map((url, i) => (i % 2 ? `(${url})` : `x${url})`))
          .join(""),
    ],
    ["adjacent glued", (n: number) => `x${urls(n).join(")x")})`],
    [
      "nested unclosed",
      (n: number) => `(${urls(n).join("(")}${".".repeat(n)}"`,
    ],
  ])(
    "visits each character of %s URLs a bounded number of times",
    (_, make) => {
      const value = make(400);

      expect(sweptCharacters(value)).toBeLessThan(6 * value.length);
    }
  );
});
